import { describe, it, expect, beforeEach } from "vitest";
import { stringAsciiCV, stringUtf8CV, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 300;
const ERR_INVALID_TITLE = 301;
const ERR_INVALID_IPFS_HASH = 302;
const ERR_INVALID_DESCRIPTION = 303;
const ERR_INVALID_CATEGORY = 304;
const ERR_INVALID_VERSION = 305;
const ERR_INVALID_ROYALTY_RATE = 306;
const ERR_INVALID_TAGS = 307;
const ERR_CONTENT_NOT_FOUND = 309;
const ERR_MAX_CONTENTS_EXCEEDED = 316;
const ERR_AUTHORITY_NOT_VERIFIED = 311;
const ERR_INVALID_CONTENT_TYPE = 317;
const ERR_INVALID_LANGUAGE = 318;

interface Content {
  title: string;
  ipfsHash: string;
  description: string;
  category: string;
  version: number;
  royaltyRate: number;
  tags: string[];
  timestamp: number;
  author: string;
  contentType: string;
  language: string;
  status: boolean;
}

interface ContentUpdate {
  updateTitle: string;
  updateIpfsHash: string;
  updateDescription: string;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T | number;
}

class ContentRegistryMock {
  state: {
    nextContentId: number;
    maxContents: number;
    creationFee: number;
    authorityContract: string | null;
    contents: Map<number, Content>;
    contentUpdates: Map<number, ContentUpdate>;
    contentsByTitle: Map<string, number>;
  } = {
    nextContentId: 0,
    maxContents: 10000,
    creationFee: 500,
    authorityContract: null,
    contents: new Map(),
    contentUpdates: new Map(),
    contentsByTitle: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  stxTransfers: Array<{ amount: number; from: string; to: string | null }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextContentId: 0,
      maxContents: 10000,
      creationFee: 500,
      authorityContract: null,
      contents: new Map(),
      contentUpdates: new Map(),
      contentsByTitle: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.stxTransfers = [];
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setCreationFee(newFee: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    this.state.creationFee = newFee;
    return { ok: true, value: true };
  }

  submitContent(
    title: string,
    ipfsHash: string,
    description: string,
    category: string,
    version: number,
    royaltyRate: number,
    tags: string[],
    contentType: string,
    language: string
  ): Result<number> {
    if (this.state.nextContentId >= this.state.maxContents) return { ok: false, value: ERR_MAX_CONTENTS_EXCEEDED };
    if (!title || title.length > 256) return { ok: false, value: ERR_INVALID_TITLE };
    if (ipfsHash.length !== 46 || ipfsHash[0] !== "Q") return { ok: false, value: ERR_INVALID_IPFS_HASH };
    if (description.length > 1024) return { ok: false, value: ERR_INVALID_DESCRIPTION };
    if (!category || category.length > 50) return { ok: false, value: ERR_INVALID_CATEGORY };
    if (version <= 0) return { ok: false, value: ERR_INVALID_VERSION };
    if (royaltyRate < 0 || royaltyRate > 20) return { ok: false, value: ERR_INVALID_ROYALTY_RATE };
    if (tags.length > 10) return { ok: false, value: ERR_INVALID_TAGS };
    if (!["guide", "article", "video"].includes(contentType)) return { ok: false, value: ERR_INVALID_CONTENT_TYPE };
    if (!["en", "es", "fr"].includes(language)) return { ok: false, value: ERR_INVALID_LANGUAGE };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };

    this.stxTransfers.push({ amount: this.state.creationFee, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextContentId;
    const content: Content = {
      title,
      ipfsHash,
      description,
      category,
      version,
      royaltyRate,
      tags,
      timestamp: this.blockHeight,
      author: this.caller,
      contentType,
      language,
      status: true,
    };
    this.state.contents.set(id, content);
    this.state.contentsByTitle.set(title, id);
    this.state.nextContentId++;
    return { ok: true, value: id };
  }

  getContent(id: number): Content | null {
    return this.state.contents.get(id) || null;
  }

  updateContent(id: number, updateTitle: string, updateIpfsHash: string, updateDescription: string): Result<boolean> {
    const content = this.state.contents.get(id);
    if (!content) return { ok: false, value: ERR_CONTENT_NOT_FOUND };
    if (content.author !== this.caller) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!updateTitle || updateTitle.length > 256) return { ok: false, value: ERR_INVALID_TITLE };
    if (updateIpfsHash.length !== 46 || updateIpfsHash[0] !== "Q") return { ok: false, value: ERR_INVALID_IPFS_HASH };
    if (updateDescription.length > 1024) return { ok: false, value: ERR_INVALID_DESCRIPTION };

    const updated: Content = {
      ...content,
      title: updateTitle,
      ipfsHash: updateIpfsHash,
      description: updateDescription,
      timestamp: this.blockHeight,
    };
    this.state.contents.set(id, updated);
    this.state.contentsByTitle.delete(content.title);
    this.state.contentsByTitle.set(updateTitle, id);
    this.state.contentUpdates.set(id, {
      updateTitle,
      updateIpfsHash,
      updateDescription,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  updateVerified(id: number, verified: boolean): Result<boolean> {
    const content = this.state.contents.get(id);
    if (!content) return { ok: false, value: ERR_CONTENT_NOT_FOUND };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    const updated: Content = {
      ...content,
      status: verified,
    };
    this.state.contents.set(id, updated);
    return { ok: true, value: true };
  }

  checkContentExistence(title: string): Result<boolean> {
    return { ok: true, value: this.state.contentsByTitle.has(title) };
  }
}

describe("ContentRegistry", () => {
  let contract: ContentRegistryMock;

  beforeEach(() => {
    contract = new ContentRegistryMock();
    contract.reset();
  });

  it("submits content successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.submitContent(
      "Health Guide",
      "Qm12345678901234567890123456789012345678901234",
      "A guide to health",
      "wellness",
      1,
      10,
      ["tag1", "tag2"],
      "guide",
      "en"
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);

    const content = contract.getContent(0);
    expect(content?.title).toBe("Health Guide");
    expect(content?.ipfsHash).toBe("Qm12345678901234567890123456789012345678901234");
    expect(content?.description).toBe("A guide to health");
    expect(content?.category).toBe("wellness");
    expect(content?.version).toBe(1);
    expect(content?.royaltyRate).toBe(10);
    expect(content?.tags).toEqual(["tag1", "tag2"]);
    expect(content?.contentType).toBe("guide");
    expect(content?.language).toBe("en");
    expect(content?.status).toBe(true);
    expect(contract.stxTransfers).toEqual([{ amount: 500, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects content submission without authority contract", () => {
    const result = contract.submitContent(
      "NoAuth",
      "Qm12345678901234567890123456789012345678901234",
      "Description",
      "category",
      1,
      10,
      [],
      "guide",
      "en"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("rejects invalid title", () => {
    contract.setAuthorityContract("ST2TEST");
    const longTitle = "a".repeat(257);
    const result = contract.submitContent(
      longTitle,
      "Qm12345678901234567890123456789012345678901234",
      "Description",
      "category",
      1,
      10,
      [],
      "guide",
      "en"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_TITLE);
  });

  it("rejects invalid ipfs hash", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.submitContent(
      "Title",
      "InvalidHash",
      "Description",
      "category",
      1,
      10,
      [],
      "guide",
      "en"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_IPFS_HASH);
  });

  it("rejects update for non-existent content", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.updateContent(99, "New Title", "Qmabcdefghij01234567890123456789012345678901234", "New Desc");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_CONTENT_NOT_FOUND);
  });

  it("rejects update by non-author", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitContent(
      "Title",
      "Qm12345678901234567890123456789012345678901234",
      "Desc",
      "category",
      1,
      10,
      [],
      "guide",
      "en"
    );
    contract.caller = "ST3FAKE";
    const result = contract.updateContent(0, "New Title", "Qmabcdefghij01234567890123456789012345678901234", "New Desc");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("sets creation fee successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setCreationFee(1000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.creationFee).toBe(1000);
    contract.submitContent(
      "Title",
      "Qm12345678901234567890123456789012345678901234",
      "Desc",
      "category",
      1,
      10,
      [],
      "guide",
      "en"
    );
    expect(contract.stxTransfers).toEqual([{ amount: 1000, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects creation fee change without authority contract", () => {
    const result = contract.setCreationFee(1000);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("checks content existence correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitContent(
      "Test Title",
      "Qm12345678901234567890123456789012345678901234",
      "Desc",
      "category",
      1,
      10,
      [],
      "guide",
      "en"
    );
    const result = contract.checkContentExistence("Test Title");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const result2 = contract.checkContentExistence("NonExistent");
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(false);
  });

  it("rejects content submission with empty title", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.submitContent(
      "",
      "Qm12345678901234567890123456789012345678901234",
      "Desc",
      "category",
      1,
      10,
      [],
      "guide",
      "en"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_TITLE);
  });

  it("rejects content submission with max contents exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.state.maxContents = 1;
    contract.submitContent(
      "Title1",
      "Qm12345678901234567890123456789012345678901234",
      "Desc1",
      "cat1",
      1,
      10,
      [],
      "guide",
      "en"
    );
    const result = contract.submitContent(
      "Title2",
      "Qmabcdefghij01234567890123456789012345678901234",
      "Desc2",
      "cat2",
      2,
      15,
      [],
      "article",
      "es"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_CONTENTS_EXCEEDED);
  });

  it("sets authority contract successfully", () => {
    const result = contract.setAuthorityContract("ST2TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.authorityContract).toBe("ST2TEST");
  });

  it("rejects invalid authority contract", () => {
    const result = contract.setAuthorityContract("SP000000000000000000002Q6VF78");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("updates verified status successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitContent(
      "Title",
      "Qm12345678901234567890123456789012345678901234",
      "Desc",
      "category",
      1,
      10,
      [],
      "guide",
      "en"
    );
    const result = contract.updateVerified(0, false);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const content = contract.getContent(0);
    expect(content?.status).toBe(false);
  });

  it("rejects verified update without authority", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.submitContent(
      "Title",
      "Qm12345678901234567890123456789012345678901234",
      "Desc",
      "category",
      1,
      10,
      [],
      "guide",
      "en"
    );
    contract.state.authorityContract = null;
    const result = contract.updateVerified(0, false);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });
});