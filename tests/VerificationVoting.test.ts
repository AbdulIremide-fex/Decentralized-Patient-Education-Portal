import { describe, it, expect, beforeEach } from "vitest";
import { ClarityValue, cvToString, uintCV, principalCV, boolCV, stringAsciiCV, listCV, tupleCV, optionalCV, noneCV, someCV } from "@stacks/transactions";

const ERR_NOT_VERIFIER = 400;
const ERR_ALREADY_VOTED = 401;
const ERR_VOTING_CLOSED = 402;
const ERR_NOT_AUTHORIZED = 403;
const ERR_INVALID_CONTENT_ID = 404;
const ERR_VOTING_NOT_STARTED = 405;
const ERR_INSUFFICIENT_QUORUM = 406;
const ERR_INVALID_STAKE = 407;
const ERR_STAKE_REQUIRED = 408;
const ERR_VOTING_EXPIRED = 409;
const ERR_INVALID_WEIGHT = 410;
const ERR_MAX_VOTERS_EXCEEDED = 411;
const ERR_INVALID_TIMESTAMP = 412;
const ERR_ALREADY_VERIFIED = 413;
const ERR_INVALID_VERIFIER_LEVEL = 414;
const ERR_LOW_REPUTATION = 415;
const ERR_INVALID_PROPOSAL_TYPE = 416;
const ERR_PROPOSAL_NOT_FOUND = 417;
const ERR_INVALID_VOTE_WEIGHT = 418;
const ERR_NO_ACTIVE_VOTES = 419;
const ERR_INVALID_ADMIN = 420;

interface VoteData {
  yes: number;
  no: number;
  totalWeight: number;
  voters: string[];
  weights: number[];
}

interface VotingStatus {
  active: boolean;
  startBlock: number;
  endBlock: number;
  proposalType: number;
}

interface Proposal {
  description: string;
  proposer: string;
}

interface Result<T> {
  ok: boolean;
  value: T | number;
}

class VerificationVotingMock {
  state: {
    admin: string;
    minStake: number;
    maxVoters: number;
    reputationThreshold: number;
    votes: Map<number, VoteData>;
    votingStatus: Map<number, VotingStatus>;
    contentVerified: Map<number, boolean>;
    verifierStakes: Map<string, number>;
    verifierReputation: Map<string, number>;
    verifierLevel: Map<string, number>;
    proposals: Map<number, Proposal>;
  } = {
    admin: "ST1ADMIN",
    minStake: 1000,
    maxVoters: 100,
    reputationThreshold: 50,
    votes: new Map(),
    votingStatus: new Map(),
    contentVerified: new Map(),
    verifierStakes: new Map(),
    verifierReputation: new Map(),
    verifierLevel: new Map(),
    proposals: new Map(),
  };

  blockHeight: number = 0;
  caller: string = "ST1TEST";
  stxTransfers: Array<{ amount: number; from: string; to: string }> = [];
  events: Array<{ event: string; data: any }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      admin: "ST1ADMIN",
      minStake: 1000,
      maxVoters: 100,
      reputationThreshold: 50,
      votes: new Map(),
      votingStatus: new Map(),
      contentVerified: new Map(),
      verifierStakes: new Map(),
      verifierReputation: new Map(),
      verifierLevel: new Map(),
      proposals: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.stxTransfers = [];
    this.events = [];
  }

  setAdmin(newAdmin: string): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.admin = newAdmin;
    return { ok: true, value: true };
  }

  setMinStake(newStake: number): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newStake < 1000) return { ok: false, value: ERR_INVALID_STAKE };
    this.state.minStake = newStake;
    return { ok: true, value: true };
  }

  setMaxVoters(newMax: number): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newMax <= 0) return { ok: false, value: ERR_MAX_VOTERS_EXCEEDED };
    this.state.maxVoters = newMax;
    return { ok: true, value: true };
  }

  setReputationThreshold(newThreshold: number): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.reputationThreshold = newThreshold;
    return { ok: true, value: true };
  }

  stakeForVerification(amount: number): Result<boolean> {
    if (amount < this.state.minStake) return { ok: false, value: ERR_INVALID_STAKE };
    this.stxTransfers.push({ amount, from: this.caller, to: "contract" });
    const current = this.state.verifierStakes.get(this.caller) || 0;
    this.state.verifierStakes.set(this.caller, current + amount);
    return { ok: true, value: true };
  }

  withdrawStake(amount: number): Result<boolean> {
    const current = this.state.verifierStakes.get(this.caller) || 0;
    if (current < amount) return { ok: false, value: ERR_INVALID_STAKE };
    this.stxTransfers.push({ amount, from: "contract", to: this.caller });
    this.state.verifierStakes.set(this.caller, current - amount);
    return { ok: true, value: true };
  }

  updateVerifierLevel(verifier: string, newLevel: number): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newLevel < 1 || newLevel > 5) return { ok: false, value: ERR_INVALID_VERIFIER_LEVEL };
    this.state.verifierLevel.set(verifier, newLevel);
    return { ok: true, value: true };
  }

  updateReputation(verifier: string, delta: number): Result<boolean> {
    const current = this.state.verifierReputation.get(verifier) || 0;
    this.state.verifierReputation.set(verifier, current + delta);
    return { ok: true, value: true };
  }

  createProposal(proposalId: number, description: string, ptype: number): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (ptype !== 1 && ptype !== 2) return { ok: false, value: ERR_INVALID_PROPOSAL_TYPE };
    if (this.state.proposals.has(proposalId)) return { ok: false, value: ERR_GROUP_ALREADY_EXISTS };
    this.state.proposals.set(proposalId, { description, proposer: this.caller });
    return { ok: true, value: true };
  }

  startVoting(contentId: number, ptype: number): Result<boolean> {
    if (contentId <= 0) return { ok: false, value: ERR_INVALID_CONTENT_ID };
    if (ptype !== 1 && ptype !== 2) return { ok: false, value: ERR_INVALID_PROPOSAL_TYPE };
    if (this.caller !== "ST1AUTHOR") return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (this.state.contentVerified.get(contentId) === true) return { ok: false, value: ERR_ALREADY_VERIFIED };
    this.state.votingStatus.set(contentId, { active: true, startBlock: this.blockHeight, endBlock: this.blockHeight + 144, proposalType: ptype });
    this.state.votes.set(contentId, { yes: 0, no: 0, totalWeight: 0, voters: [], weights: [] });
    this.events.push({ event: "voting-started", data: { id: contentId } });
    return { ok: true, value: true };
  }

  vote(contentId: number, approve: boolean, weight: number): Result<boolean> {
    const voteData = this.state.votes.get(contentId);
    if (!voteData) return { ok: false, value: ERR_NO_ACTIVE_VOTES };
    const status = this.state.votingStatus.get(contentId);
    if (!status) return { ok: false, value: ERR_VOTING_NOT_STARTED };
    if (!status.active) return { ok: false, value: ERR_VOTING_CLOSED };
    if (this.blockHeight > status.endBlock) return { ok: false, value: ERR_VOTING_EXPIRED };
    const stake = this.state.verifierStakes.get(this.caller) || 0;
    if (stake < this.state.minStake) return { ok: false, value: ERR_STAKE_REQUIRED };
    const rep = this.state.verifierReputation.get(this.caller) || 0;
    if (rep < this.state.reputationThreshold) return { ok: false, value: ERR_LOW_REPUTATION };
    if (voteData.voters.includes(this.caller)) return { ok: false, value: ERR_ALREADY_VOTED };
    if (voteData.voters.length >= this.state.maxVoters) return { ok: false, value: ERR_MAX_VOTERS_EXCEEDED };
    if (weight > 100) return { ok: false, value: ERR_INVALID_VOTE_WEIGHT };
    const level = this.state.verifierLevel.get(this.caller) || 1;
    const adjustedWeight = weight * level;
    const newYes = approve ? voteData.yes + adjustedWeight : voteData.yes;
    const newNo = approve ? voteData.no : voteData.no + adjustedWeight;
    const newTotal = voteData.totalWeight + adjustedWeight;
    const newVoters = [...voteData.voters, this.caller];
    const newWeights = [...voteData.weights, adjustedWeight];
    this.state.votes.set(contentId, { yes: newYes, no: newNo, totalWeight: newTotal, voters: newVoters, weights: newWeights });
    this.events.push({ event: "vote-cast", data: { id: contentId, voter: this.caller, approve } });
    return { ok: true, value: true };
  }

  closeVoting(contentId: number): Result<boolean> {
    const voteData = this.state.votes.get(contentId);
    if (!voteData) return { ok: false, value: ERR_NO_ACTIVE_VOTES };
    const status = this.state.votingStatus.get(contentId);
    if (!status) return { ok: false, value: ERR_VOTING_NOT_STARTED };
    if (!status.active) return { ok: false, value: ERR_VOTING_CLOSED };
    if (this.caller !== this.state.admin && this.blockHeight <= status.endBlock) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (voteData.voters.length < 10) return { ok: false, value: ERR_INSUFFICIENT_QUORUM };
    this.state.votingStatus.set(contentId, { ...status, active: false });
    const yesPercent = voteData.totalWeight > 0 ? (voteData.yes * 100) / voteData.totalWeight : 0;
    if (yesPercent >= 70) {
      this.state.contentVerified.set(contentId, true);
      this.events.push({ event: "content-verified", data: { id: contentId } });
      return { ok: true, value: true };
    } else {
      this.events.push({ event: "verification-failed", data: { id: contentId } });
      return { ok: true, value: false };
    }
  }

  extendVotingPeriod(contentId: number, extension: number): Result<boolean> {
    const status = this.state.votingStatus.get(contentId);
    if (!status) return { ok: false, value: ERR_VOTING_NOT_STARTED };
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!status.active) return { ok: false, value: ERR_VOTING_CLOSED };
    this.state.votingStatus.set(contentId, { ...status, endBlock: status.endBlock + extension });
    return { ok: true, value: true };
  }

  revokeVote(contentId: number): Result<boolean> {
    const voteData = this.state.votes.get(contentId);
    if (!voteData) return { ok: false, value: ERR_NO_ACTIVE_VOTES };
    const status = this.state.votingStatus.get(contentId);
    if (!status) return { ok: false, value: ERR_VOTING_NOT_STARTED };
    if (!status.active) return { ok: false, value: ERR_VOTING_CLOSED };
    if (this.blockHeight > status.endBlock) return { ok: false, value: ERR_VOTING_EXPIRED };
    const index = voteData.voters.indexOf(this.caller);
    if (index === -1) return { ok: false, value: ERR_ALREADY_VOTED };
    const weight = voteData.weights[index];
    const wasYes = voteData.yes > 0;
    const newYes = wasYes ? voteData.yes - weight : voteData.yes;
    const newNo = wasYes ? voteData.no : voteData.no - weight;
    const newTotal = voteData.totalWeight - weight;
    const newVoters = voteData.voters.filter(v => v !== this.caller);
    const newWeights = voteData.weights.filter((_, i) => i !== index);
    this.state.votes.set(contentId, { yes: newYes, no: newNo, totalWeight: newTotal, voters: newVoters, weights: newWeights });
    return { ok: true, value: true };
  }

  getVoterWeight(contentId: number, voter: string): Result<number> {
    const voteData = this.state.votes.get(contentId);
    if (!voteData) return { ok: false, value: ERR_NO_ACTIVE_VOTES };
    const index = voteData.voters.indexOf(voter);
    if (index === -1) return { ok: false, value: ERR_NOT_VERIFIER };
    return { ok: true, value: voteData.weights[index] };
  }

  slashVerifier(verifier: string, amount: number): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    const current = this.state.verifierStakes.get(verifier) || 0;
    if (current < amount) return { ok: false, value: ERR_INVALID_STAKE };
    this.state.verifierStakes.set(verifier, current - amount);
    this.updateReputation(verifier, -amount);
    return { ok: true, value: true };
  }

  rewardVerifier(verifier: string, amount: number): Result<boolean> {
    if (this.caller !== this.state.admin) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.stxTransfers.push({ amount, from: "contract", to: verifier });
    this.updateReputation(verifier, amount);
    return { ok: true, value: true };
  }
}

describe("VerificationVoting Contract Tests", () => {
  let contract: VerificationVotingMock;

  beforeEach(() => {
    contract = new VerificationVotingMock();
    contract.reset();
  });

  it("sets admin successfully", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.setAdmin("ST2NEWADMIN");
    expect(result.ok).toBe(true);
    expect(contract.state.admin).toBe("ST2NEWADMIN");
  });

  it("rejects set admin from non-admin", () => {
    contract.caller = "ST1TEST";
    const result = contract.setAdmin("ST2NEWADMIN");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("sets min stake successfully", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.setMinStake(2000);
    expect(result.ok).toBe(true);
    expect(contract.state.minStake).toBe(2000);
  });

  it("rejects set min stake below minimum", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.setMinStake(500);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_STAKE);
  });

  it("sets max voters successfully", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.setMaxVoters(200);
    expect(result.ok).toBe(true);
    expect(contract.state.maxVoters).toBe(200);
  });

  it("rejects set max voters to zero", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.setMaxVoters(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_VOTERS_EXCEEDED);
  });

  it("sets reputation threshold successfully", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.setReputationThreshold(100);
    expect(result.ok).toBe(true);
    expect(contract.state.reputationThreshold).toBe(100);
  });

  it("stakes for verification successfully", () => {
    const result = contract.stakeForVerification(1500);
    expect(result.ok).toBe(true);
    expect(contract.state.verifierStakes.get("ST1TEST")).toBe(1500);
    expect(contract.stxTransfers).toEqual([{ amount: 1500, from: "ST1TEST", to: "contract" }]);
  });

  it("rejects stake below min", () => {
    const result = contract.stakeForVerification(500);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_STAKE);
  });

  it("withdraws stake successfully", () => {
    contract.stakeForVerification(1500);
    const result = contract.withdrawStake(500);
    expect(result.ok).toBe(true);
    expect(contract.state.verifierStakes.get("ST1TEST")).toBe(1000);
    expect(contract.stxTransfers[1]).toEqual({ amount: 500, from: "contract", to: "ST1TEST" });
  });

  it("rejects withdraw more than staked", () => {
    contract.stakeForVerification(1500);
    const result = contract.withdrawStake(2000);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_STAKE);
  });

  it("updates verifier level successfully", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.updateVerifierLevel("ST1TEST", 3);
    expect(result.ok).toBe(true);
    expect(contract.state.verifierLevel.get("ST1TEST")).toBe(3);
  });

  it("rejects invalid verifier level", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.updateVerifierLevel("ST1TEST", 6);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_VERIFIER_LEVEL);
  });

  it("updates reputation successfully", () => {
    const result = contract.updateReputation("ST1TEST", 20);
    expect(result.ok).toBe(true);
    expect(contract.state.verifierReputation.get("ST1TEST")).toBe(20);
  });

  it("creates proposal successfully", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.createProposal(1, "Test Proposal", 1);
    expect(result.ok).toBe(true);
    const proposal = contract.state.proposals.get(1);
    expect(proposal?.description).toBe("Test Proposal");
  });

  it("starts voting successfully", () => {
    contract.caller = "ST1AUTHOR";
    const result = contract.startVoting(1, 1);
    expect(result.ok).toBe(true);
    const status = contract.state.votingStatus.get(1);
    expect(status?.active).toBe(true);
    expect(contract.events[0].event).toBe("voting-started");
  });

  it("rejects start voting if already verified", () => {
    contract.state.contentVerified.set(1, true);
    contract.caller = "ST1AUTHOR";
    const result = contract.startVoting(1, 1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ALREADY_VERIFIED);
  });

  it("votes successfully", () => {
    contract.caller = "ST1AUTHOR";
    contract.startVoting(1, 1);
    contract.caller = "ST1TEST";
    contract.stakeForVerification(1000);
    contract.state.verifierReputation.set("ST1TEST", 50);
    contract.state.verifierLevel.set("ST1TEST", 2);
    const result = contract.vote(1, true, 50);
    expect(result.ok).toBe(true);
    const voteData = contract.state.votes.get(1);
    expect(voteData?.yes).toBe(100);
    expect(voteData?.totalWeight).toBe(100);
  });

  it("rejects vote with low stake", () => {
    contract.caller = "ST1AUTHOR";
    contract.startVoting(1, 1);
    contract.caller = "ST1TEST";
    const result = contract.vote(1, true, 50);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_STAKE_REQUIRED);
  });

  it("rejects vote with low reputation", () => {
    contract.caller = "ST1AUTHOR";
    contract.startVoting(1, 1);
    contract.caller = "ST1TEST";
    contract.stakeForVerification(1000);
    const result = contract.vote(1, true, 50);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_LOW_REPUTATION);
  });

  it("closes voting successfully with approval", () => {
    contract.caller = "ST1AUTHOR";
    contract.startVoting(1, 1);
    contract.caller = "ST1TEST";
    contract.stakeForVerification(1000);
    contract.state.verifierReputation.set("ST1TEST", 50);
    for (let i = 0; i < 10; i++) {
      contract.caller = `ST${i}VERIFIER`;
      contract.stakeForVerification(1000);
      contract.state.verifierReputation.set(`ST${i}VERIFIER`, 50);
      contract.vote(1, true, 10);
    }
    contract.caller = "ST1ADMIN";
    const result = contract.closeVoting(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.contentVerified.get(1)).toBe(true);
  });

  it("closes voting with rejection", () => {
    contract.caller = "ST1AUTHOR";
    contract.startVoting(1, 1);
    contract.caller = "ST1TEST";
    contract.stakeForVerification(1000);
    contract.state.verifierReputation.set("ST1TEST", 50);
    for (let i = 0; i < 10; i++) {
      contract.caller = `ST${i}VERIFIER`;
      contract.stakeForVerification(1000);
      contract.state.verifierReputation.set(`ST${i}VERIFIER`, 50);
      contract.vote(1, false, 10);
    }
    contract.caller = "ST1ADMIN";
    const result = contract.closeVoting(1);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(false);
  });

  it("rejects close voting without quorum", () => {
    contract.caller = "ST1AUTHOR";
    contract.startVoting(1, 1);
    contract.caller = "ST1ADMIN";
    const result = contract.closeVoting(1);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INSUFFICIENT_QUORUM);
  });

  it("extends voting period successfully", () => {
    contract.caller = "ST1AUTHOR";
    contract.startVoting(1, 1);
    contract.caller = "ST1ADMIN";
    const result = contract.extendVotingPeriod(1, 100);
    expect(result.ok).toBe(true);
    const status = contract.state.votingStatus.get(1);
    expect(status?.endBlock).toBe(244);
  });

  it("revokes vote successfully", () => {
    contract.caller = "ST1AUTHOR";
    contract.startVoting(1, 1);
    contract.caller = "ST1TEST";
    contract.stakeForVerification(1000);
    contract.state.verifierReputation.set("ST1TEST", 50);
    contract.vote(1, true, 50);
    const result = contract.revokeVote(1);
    expect(result.ok).toBe(true);
    const voteData = contract.state.votes.get(1);
    expect(voteData?.yes).toBe(0);
    expect(voteData?.voters.length).toBe(0);
  });

  it("gets voter weight successfully", () => {
    contract.caller = "ST1AUTHOR";
    contract.startVoting(1, 1);
    contract.caller = "ST1TEST";
    contract.stakeForVerification(1000);
    contract.state.verifierReputation.set("ST1TEST", 50);
    contract.state.verifierLevel.set("ST1TEST", 2);
    contract.vote(1, true, 50);
    const result = contract.getVoterWeight(1, "ST1TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(100);
  });

  it("slashes verifier successfully", () => {
    contract.stakeForVerification(1500);
    contract.caller = "ST1ADMIN";
    const result = contract.slashVerifier("ST1TEST", 500);
    expect(result.ok).toBe(true);
    expect(contract.state.verifierStakes.get("ST1TEST")).toBe(1000);
    expect(contract.state.verifierReputation.get("ST1TEST")).toBe(-500);
  });

  it("rewards verifier successfully", () => {
    contract.caller = "ST1ADMIN";
    const result = contract.rewardVerifier("ST1TEST", 500);
    expect(result.ok).toBe(true);
    expect(contract.state.verifierReputation.get("ST1TEST")).toBe(500);
    expect(contract.stxTransfers).toEqual([{ amount: 500, from: "contract", to: "ST1TEST" }]);
  });
});