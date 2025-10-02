ContentRegistry.clar
(define-constant ERR-NOT-AUTHORIZED u300)
(define-constant ERR-INVALID-TITLE u301)
(define-constant ERR-INVALID-IPFS-HASH u302)
(define-constant ERR-INVALID-DESCRIPTION u303)
(define-constant ERR-INVALID-CATEGORY u304)
(define-constant ERR-INVALID-VERSION u305)
(define-constant ERR-INVALID-ROYALTY-RATE u306)
(define-constant ERR-INVALID-TAGS u307)
(define-constant ERR-CONTENT-ALREADY-EXISTS u308)
(define-constant ERR-CONTENT-NOT-FOUND u309)
(define-constant ERR-INVALID-TIMESTAMP u310)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u311)
(define-constant ERR-INVALID-MIN-ROYALTY u312)
(define-constant ERR-INVALID-MAX-ROYALTY u313)
(define-constant ERR-UPDATE-NOT-ALLOWED u314)
(define-constant ERR-INVALID-UPDATE-PARAM u315)
(define-constant ERR-MAX-CONTENTS-EXCEEDED u316)
(define-constant ERR-INVALID-CONTENT-TYPE u317)
(define-constant ERR-INVALID-LANGUAGE u318)
(define-constant ERR-INVALID-STATUS u319)
(define-constant ERR-INVALID-OWNER u320)

(define-data-var next-content-id uint u0)
(define-data-var max-contents uint u10000)
(define-data-var creation-fee uint u500)
(define-data-var authority-contract (optional principal) none)

(define-map contents
  uint
  {
    title: (string-utf8 256),
    ipfs-hash: (string-ascii 46),
    description: (string-utf8 1024),
    category: (string-utf8 50),
    version: uint,
    royalty-rate: uint,
    tags: (list 10 (string-utf8 50)),
    timestamp: uint,
    author: principal,
    content-type: (string-utf8 50),
    language: (string-utf8 20),
    status: bool
  }
)

(define-map contents-by-title
  (string-utf8 256)
  uint)

(define-map content-updates
  uint
  {
    update-title: (string-utf8 256),
    update-ipfs-hash: (string-ascii 46),
    update-description: (string-utf8 1024),
    update-timestamp: uint,
    updater: principal
  }
)

(define-read-only (get-content (id uint))
  (map-get? contents id)
)

(define-read-only (get-content-updates (id uint))
  (map-get? content-updates id)
)

(define-read-only (is-content-registered (title (string-utf8 256)))
  (is-some (map-get? contents-by-title title))
)

(define-private (validate-title (title (string-utf8 256)))
  (if (and (> (len title) u0) (<= (len title) u256))
      (ok true)
      (err ERR-INVALID-TITLE))
)

(define-private (validate-ipfs-hash (hash (string-ascii 46)))
  (if (and (is-eq (len hash) u46) (is-eq (slice? hash u0 u1) "Q"))
      (ok true)
      (err ERR-INVALID-IPFS-HASH))
)

(define-private (validate-description (desc (string-utf8 1024)))
  (if (<= (len desc) u1024)
      (ok true)
      (err ERR-INVALID-DESCRIPTION))
)

(define-private (validate-category (cat (string-utf8 50)))
  (if (and (> (len cat) u0) (<= (len cat) u50))
      (ok true)
      (err ERR-INVALID-CATEGORY))
)

(define-private (validate-version (ver uint))
  (if (> ver u0)
      (ok true)
      (err ERR-INVALID-VERSION))
)

(define-private (validate-royalty-rate (rate uint))
  (if (and (>= rate u0) (<= rate u20))
      (ok true)
      (err ERR-INVALID-ROYALTY-RATE))
)

(define-private (validate-tags (tags (list 10 (string-utf8 50))))
  (if (<= (len tags) u10)
      (ok true)
      (err ERR-INVALID-TAGS))
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
      (ok true)
      (err ERR-INVALID-TIMESTAMP))
)

(define-private (validate-content-type (ctype (string-utf8 50)))
  (if (or (is-eq ctype "guide") (is-eq ctype "article") (is-eq ctype "video"))
      (ok true)
      (err ERR-INVALID-CONTENT-TYPE))
)

(define-private (validate-language (lang (string-utf8 20)))
  (if (or (is-eq lang "en") (is-eq lang "es") (is-eq lang "fr"))
      (ok true)
      (err ERR-INVALID-LANGUAGE))
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-NOT-AUTHORIZED))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-contents (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-INVALID-UPDATE-PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-contents new-max)
    (ok true)
  )
)

(define-public (set-creation-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID-UPDATE-PARAM))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set creation-fee new-fee)
    (ok true)
  )
)

(define-public (submit-content
  (title (string-utf8 256))
  (ipfs-hash (string-ascii 46))
  (description (string-utf8 1024))
  (category (string-utf8 50))
  (version uint)
  (royalty-rate uint)
  (tags (list 10 (string-utf8 50)))
  (content-type (string-utf8 50))
  (language (string-utf8 20))
)
  (let (
        (next-id (var-get next-content-id))
        (current-max (var-get max-contents))
        (authority (var-get authority-contract))
      )
    (asserts! (< next-id current-max) (err ERR-MAX-CONTENTS-EXCEEDED))
    (try! (validate-title title))
    (try! (validate-ipfs-hash ipfs-hash))
    (try! (validate-description description))
    (try! (validate-category category))
    (try! (validate-version version))
    (try! (validate-royalty-rate royalty-rate))
    (try! (validate-tags tags))
    (try! (validate-content-type content-type))
    (try! (validate-language language))
    (asserts! (is-none (map-get? contents-by-title title)) (err ERR-CONTENT-ALREADY-EXISTS))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
      (try! (stx-transfer? (var-get creation-fee) tx-sender authority-recipient))
    )
    (map-set contents next-id
      {
        title: title,
        ipfs-hash: ipfs-hash,
        description: description,
        category: category,
        version: version,
        royalty-rate: royalty-rate,
        tags: tags,
        timestamp: block-height,
        author: tx-sender,
        content-type: content-type,
        language: language,
        status: true
      }
    )
    (map-set contents-by-title title next-id)
    (var-set next-content-id (+ next-id u1))
    (print { event: "content-submitted", id: next-id })
    (ok next-id)
  )
)

(define-public (update-content
  (content-id uint)
  (update-title (string-utf8 256))
  (update-ipfs-hash (string-ascii 46))
  (update-description (string-utf8 1024))
)
  (let ((content (map-get? contents content-id)))
    (match content
      c
        (begin
          (asserts! (is-eq (get author c) tx-sender) (err ERR-NOT-AUTHORIZED))
          (try! (validate-title update-title))
          (try! (validate-ipfs-hash update-ipfs-hash))
          (try! (validate-description update-description))
          (let ((existing (map-get? contents-by-title update-title)))
            (match existing
              existing-id
                (asserts! (is-eq existing-id content-id) (err ERR-CONTENT-ALREADY-EXISTS))
              (begin true)
            )
          )
          (let ((old-title (get title c)))
            (if (is-eq old-title update-title)
                (ok true)
                (begin
                  (map-delete contents-by-title old-title)
                  (map-set contents-by-title update-title content-id)
                  (ok true)
                )
            )
          )
          (map-set contents content-id
            {
              title: update-title,
              ipfs-hash: update-ipfs-hash,
              description: update-description,
              category: (get category c),
              version: (get version c),
              royalty-rate: (get royalty-rate c),
              tags: (get tags c),
              timestamp: block-height,
              author: (get author c),
              content-type: (get content-type c),
              language: (get language c),
              status: (get status c)
            }
          )
          (map-set content-updates content-id
            {
              update-title: update-title,
              update-ipfs-hash: update-ipfs-hash,
              update-description: update-description,
              update-timestamp: block-height,
              updater: tx-sender
            }
          )
          (print { event: "content-updated", id: content-id })
          (ok true)
        )
      (err ERR-CONTENT-NOT-FOUND)
    )
  )
)

(define-public (update-verified (id uint) (verified bool))
  (let ((content (map-get? contents id)))
    (match content
      c
        (begin
          (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
          (map-set contents id
            (merge c { status: verified })
          )
          (ok true)
        )
      (err ERR-CONTENT-NOT-FOUND)
    )
  )
)

(define-public (get-content-count)
  (ok (var-get next-content-id))
)

(define-public (check-content-existence (title (string-utf8 256)))
  (ok (is-content-registered title))
)