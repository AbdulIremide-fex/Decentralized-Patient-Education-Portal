# HealthPeer: Decentralized Patient Education Portal

## Overview

HealthPeer is a Web3-based decentralized platform for patient education, enabling peer-to-peer (P2P) sharing of verified health guides. Built on the Stacks blockchain using Clarity smart contracts, it leverages IPFS for content storage and smart contracts for verification, royalty distribution, and governance. Contributors (e.g., doctors, researchers) upload health guides, which are verified by expert communities. Once verified, guides are shared P2P, and smart contracts automatically handle royalties based on usage (e.g., views or downloads tracked via on-chain interactions). This ensures fair compensation without intermediaries.

The platform uses a native fungible token (HPT - HealthPeer Token) for payments, royalties, and governance voting.

## Real-World Problems Solved

- **Misinformation in Health Education**: Centralized platforms often spread unverified info. HealthPeer uses decentralized verification by certified experts to ensure accuracy.
- **Limited Access in Underserved Areas**: P2P sharing via IPFS allows offline access and distribution in regions with poor internet, reducing reliance on centralized servers.
- **Lack of Incentives for Contributors**: Health experts rarely get compensated for sharing knowledge. Smart contracts enforce automatic royalties from user interactions (e.g., micro-payments or donations).
- **Centralized Control and Censorship**: Governments or corporations can alter health info. Decentralization ensures tamper-proof, community-governed content.
- **Inefficient Royalty Systems**: Traditional publishing has high overheads. Blockchain automates distributions, reducing fees and delays.
- **Patient Empowerment**: Empowers patients with verifiable, accessible guides on topics like chronic diseases, preventive care, and mental health, potentially reducing healthcare costs globally.

## Architecture

- **Frontend/Off-Chain**: A dApp (e.g., built with React) interacts with Clarity contracts via Stacks.js. Content is uploaded to IPFS, with hashes stored on-chain. P2P sharing uses IPFS pubsub or Swarm for distribution.
- **On-Chain**: 6 smart contracts handle core logic.
- **Tokenomics**: HPT tokens are used for:
  - Micro-payments to access guides (optional for premium content).
  - Staking for verifiers.
  - Royalties distributed proportionally to contributors based on on-chain "usage events" (e.g., access logs).
- **Verification Process**: Experts (verified users) vote on content. A threshold (e.g., 70% approval) verifies it.
- **P2P Integration**: Metadata (IPFS hashes) is on-chain; actual sharing is P2P off-chain, with on-chain royalties triggered by user reports or oracle feeds.

## Smart Contracts

HealthPeer involves 6 solid smart contracts written in Clarity. Each is designed for modularity, security, and efficiency. Contracts use traits (e.g., SIP-010 for fungible tokens) and include error handling, access controls, and events.

### 1. HealthToken.clar (Fungible Token for Royalties and Payments)

This contract defines the HPT fungible token compliant with SIP-010. It's used for paying access fees, distributing royalties, and governance staking.

```clarity
;; HealthToken.clar
;; SIP-010 Fungible Token for HealthPeer

(define-fungible-token health-token u1000000000) ;; Max supply: 1 billion

(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INSUFFICIENT-BALANCE u101)

(define-data-var owner principal tx-sender)

(define-trait sip010-trait
  (
    (transfer (uint principal principal (optional (buff 34))) (response bool uint))
    (get-balance (principal) (response uint uint))
    (get-total-supply () (response uint uint))
    (get-name () (response (string-ascii 32) uint))
    (get-symbol () (response (string-ascii 32) uint))
    (get-decimals () (response uint uint))
    (get-token-uri () (response (optional (string-utf8 256)) uint))
  )
)

(define-public (transfer (amount uint) (sender principal) (recipient principal) (memo (optional (buff 34))))
  (begin
    (asserts! (is-eq tx-sender sender) (err ERR-NOT-AUTHORIZED))
    (try! (ft-transfer? health-token amount sender recipient))
    (ok true)
  )
)

(define-read-only (get-balance (account principal))
  (ok (ft-get-balance health-token account))
)

(define-read-only (get-total-supply)
  (ok (ft-get-supply health-token))
)

(define-read-only (get-name)
  (ok "HealthPeer Token")
)

(define-read-only (get-symbol)
  (ok "HPT")
)

(define-read-only (get-decimals)
  (ok u6)
)

(define-read-only (get-token-uri)
  (ok (some u"https://healthpeer.example/token-metadata.json"))
)

;; Mint function for owner (e.g., initial distribution)
(define-public (mint (amount uint) (recipient principal))
  (begin
    (asserts! (is-eq tx-sender (var-get owner)) (err ERR-NOT-AUTHORIZED))
    (ft-mint? health-token amount recipient)
  )
)
```

### 2. UserRegistry.clar (User Registration and Roles)

Manages user registration with roles: User, Contributor, Verifier. Verifiers must stake HPT tokens for accountability.

```clarity
;; UserRegistry.clar
;; Registers users and assigns roles

(define-constant ROLE-USER u0)
(define-constant ROLE-CONTRIBUTOR u1)
(define-constant ROLE-VERIFIER u2)
(define-constant ERR-ALREADY-REGISTERED u200)
(define-constant ERR-INVALID-ROLE u201)
(define-constant ERR-NOT-AUTHORIZED u202)
(define-constant STAKE-AMOUNT u1000000) ;; 1 HPT (with 6 decimals)

(define-map users principal {role: uint, staked: uint})
(define-data-var owner principal tx-sender)

(define-public (register (role uint))
  (begin
    (asserts! (or (== role ROLE-CONTRIBUTOR) (== role ROLE-VERIFIER)) (err ERR-INVALID-ROLE))
    (asserts! (is-none (map-get? users tx-sender)) (err ERR-ALREADY-REGISTERED))
    (if (== role ROLE-VERIFIER)
      (try! (contract-call? .HealthToken transfer STAKE-AMOUNT tx-sender (as-contract tx-sender) none))
      (ok true)
    )
    (map-set users tx-sender {role: role, staked: (if (== role ROLE-VERIFIER) STAKE-AMOUNT u0)})
    (ok true)
  )
)

(define-public (update-role (user principal) (new-role uint))
  (begin
    (asserts! (is-eq tx-sender (var-get owner)) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-some (map-get? users user)) (err ERR-NOT-AUTHORIZED))
    (map-set users user
      (merge (unwrap-panic (map-get? users user)) {role: new-role}))
    (ok true)
  )
)

(define-read-only (get-user-role (user principal))
  (ok (get role (map-get? users user))))
```

### 3. ContentRegistry.clar (Content Metadata Storage)

Stores metadata for health guides (IPFS hash, title, author). Emits events for new submissions.

```clarity
;; ContentRegistry.clar
;; Stores health guide metadata

(define-constant ERR-NOT-CONTRIBUTOR u300)
(define-constant ERR-CONTENT-EXISTS u301)

(define-map contents uint {title: (string-ascii 256), ipfs-hash: (string-ascii 46), author: principal, verified: bool})
(define-data-var next-id uint u1)

(define-public (submit-content (title (string-ascii 256)) (ipfs-hash (string-ascii 46)))
  (let ((id (var-get next-id)))
    (asserts! (== (unwrap-panic (contract-call? .UserRegistry get-user-role tx-sender)) u1) (err ERR-NOT-CONTRIBUTOR))
    (map-set contents id {title: title, ipfs-hash: ipfs-hash, author: tx-sender, verified: false})
    (var-set next-id (+ id u1))
    (print {event: "content-submitted", id: id, author: tx-sender})
    (ok id)
  )
)

(define-read-only (get-content (id uint))
  (map-get? contents id))

(define-public (update-verified (id uint) (status bool))
  (begin
    (asserts! (is-eq tx-sender (contract-call? .VerificationVoting get-verifier-contract)) (err ERR-NOT-AUTHORIZED))
    (let ((content (unwrap-panic (map-get? contents id))))
      (map-set contents id (merge content {verified: status}))
      (ok true)
    )
  )
)
```

### 4. VerificationVoting.clar (Content Verification)

Allows verifiers to vote on content. Approves if >70% yes votes after a quorum.

```clarity
;; VerificationVoting.clar
;; Voting for content verification

(define-constant QUORUM u10) ;; Min verifiers needed
(define-constant APPROVAL-THRESHOLD u70) ;; 70%
(define-constant ERR-NOT-VERIFIER u400)
(define-constant ERR-ALREADY-VOTED u401)
(define-constant ERR-VOTING-CLOSED u402)

(define-map votes uint {yes: uint, no: uint, voters: (list 100 principal)})
(define-map voting-status uint bool) ;; true if open

(define-public (start-voting (content-id uint))
  (begin
    (asserts! (is-eq tx-sender (contract-call? .ContentRegistry get-author content-id)) (err ERR-NOT-AUTHORIZED))
    (map-set voting-status content-id true)
    (map-set votes content-id {yes: u0, no: u0, voters: (list)})
    (ok true)
  )
)

(define-public (vote (content-id uint) (approve bool))
  (let ((vote-data (unwrap-panic (map-get? votes content-id))))
    (asserts! (== (unwrap-panic (contract-call? .UserRegistry get-user-role tx-sender)) u2) (err ERR-NOT-VERIFIER))
    (asserts! (not (is-some (index-of (get voters vote-data) tx-sender))) (err ERR-ALREADY-VOTED))
    (asserts! (unwrap-panic (map-get? voting-status content-id)) (err ERR-VOTING-CLOSED))
    (map-set votes content-id
      (merge vote-data {
        yes: (if approve (+ (get yes vote-data) u1) (get yes vote-data)),
        no: (if approve (get no vote-data) (+ (get no vote-data) u1)),
        voters: (append (get voters vote-data) tx-sender)
      }))
    (ok true)
  )
)

(define-public (close-voting (content-id uint))
  (let ((vote-data (unwrap-panic (map-get? votes content-id))))
    (asserts! (>= (+ (get yes vote-data) (get no vote-data)) QUORUM) (err ERR-NOT-AUTHORIZED))
    (map-set voting-status content-id false)
    (let ((total (+ (get yes vote-data) (get no vote-data)))
          (yes-percent (/ (* (get yes vote-data) u100) total)))
      (if (>= yes-percent APPROVAL-THRESHOLD)
        (try! (contract-call? .ContentRegistry update-verified content-id true))
        (ok false)
      )
    )
    (ok true)
  )
)
```

### 5. RoyaltyDistribution.clar (Royalty Payments)

Distributes HPT tokens as royalties based on usage events (e.g., access paid by users).

```clarity
;; RoyaltyDistribution.clar
;; Handles royalty distributions

(define-constant ROYALTY-PERCENT u10) ;; 10% of access fee to platform, rest to author
(define-constant ERR-NOT-VERIFIED-CONTENT u500)
(define-constant ERR-INSUFFICIENT-PAYMENT u501)

(define-map usage uint uint) ;; content-id -> usage count
(define-data-var platform-treasury principal tx-sender)

(define-public (access-content (content-id uint) (payment uint))
  (let ((content (unwrap-panic (contract-call? .ContentRegistry get-content content-id))))
    (asserts! (get verified content) (err ERR-NOT-VERIFIED-CONTENT))
    (asserts! (>= payment u100) (err ERR-INSUFFICIENT-PAYMENT)) ;; Min payment
    (try! (contract-call? .HealthToken transfer payment tx-sender (as-contract tx-sender) none))
    (let ((royalty (/ (* payment (- u100 ROYALTY-PERCENT)) u100))
          (platform-share (/ (* payment ROYALTY-PERCENT) u100)))
      (try! (as-contract (contract-call? .HealthToken transfer royalty tx-sender (get author content) none)))
      (try! (as-contract (contract-call? .HealthToken transfer platform-share tx-sender (var-get platform-treasury) none)))
    )
    (map-set usage content-id (+ (default-to u0 (map-get? usage content-id)) u1))
    (ok true)
  )
)

(define-read-only (get-usage (content-id uint))
  (ok (default-to u0 (map-get? usage content-id))))
```

### 6. GovernanceDAO.clar (Platform Governance)

DAO for proposals (e.g., update parameters) using staked HPT votes.

```clarity
;; GovernanceDAO.clar
;; DAO for governance

(define-constant ERR-NOT-STAKED u600)
(define-constant VOTING_PERIOD u144) ;; ~1 day in blocks

(define-map proposals uint {description: (string-ascii 512), votes-for: uint, votes-against: uint, end-block: uint, executed: bool})
(define-map proposal-votes uint (list 100 principal))
(define-data-var next-proposal-id uint u1)

(define-public (create-proposal (description (string-ascii 512)))
  (let ((id (var-get next-proposal-id))
        (stake (get staked (unwrap-panic (contract-call? .UserRegistry get-user tx-sender)))))
    (asserts! (> stake u0) (err ERR-NOT-STAKED))
    (map-set proposals id {description: description, votes-for: u0, votes-against: u0, end-block: (+ block-height VOTING_PERIOD), executed: false})
    (var-set next-proposal-id (+ id u1))
    (ok id)
  )
)

(define-public (vote-proposal (proposal-id uint) (approve bool))
  (let ((proposal (unwrap-panic (map-get? proposals proposal-id)))
        (stake (get staked (unwrap-panic (contract-call? .UserRegistry get-user tx-sender)))))
    (asserts! (> stake u0) (err ERR-NOT-STAKED))
    (asserts! (< block-height (get end-block proposal)) (err ERR-VOTING-CLOSED))
    (asserts! (not (is-some (index-of (map-get? proposal-votes proposal-id) tx-sender))) (err ERR-ALREADY-VOTED))
    (map-set proposals proposal-id
      (merge proposal {
        votes-for: (if approve (+ (get votes-for proposal) stake) (get votes-for proposal)),
        votes-against: (if approve (get votes-against proposal) (+ (get votes-against proposal) stake))
      }))
    (map-set proposal-votes proposal-id (append (default-to (list) (map-get? proposal-votes proposal-id)) tx-sender))
    (ok true)
  )
)

(define-public (execute-proposal (proposal-id uint))
  (let ((proposal (unwrap-panic (map-get? proposals proposal-id))))
    (asserts! (> block-height (get end-block proposal)) (err ERR-NOT-AUTHORIZED))
    (asserts! (not (get executed proposal)) (err ERR-ALREADY-VOTED))
    (if (> (get votes-for proposal) (get votes-against proposal))
      (begin
        ;; Execute logic here (e.g., update vars in other contracts via owner)
        (print {event: "proposal-executed", id: proposal-id})
        (map-set proposals proposal-id (merge proposal {executed: true}))
        (ok true)
      )
      (ok false)
    )
  )
)
```

## Installation and Deployment

### Prerequisites
- Install Clarinet: `cargo install clarinet`
- Stacks Wallet for testnet/mainnet deployment.
- IPFS node for content storage.

### Steps
1. Clone the repo: `git clone <repo-url>`
2. Navigate: `cd healthpeer`
3. Initialize Clarinet project: `clarinet new .`
4. Add contracts to `/contracts` folder.
5. Test: `clarinet test`
6. Deploy to testnet: Use Clarinet console or Hiro's tools.
7. Integrate with dApp: Use @stacks/transactions for frontend calls.

## Security Notes
- Audits recommended before mainnet.
- Use read-only functions for queries.
- Error codes for reversion.

## Contributing
Fork and PR. Focus on improving verification or adding oracle for real usage tracking.

## License
MIT