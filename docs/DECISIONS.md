# Decision log: how we got here, and what we rejected

Read this before proposing a "better" design. Most alternatives were already considered.

## 1. Original idea (rejected as designed)
"Pay by looking at someone": the glasses recognise a face, a central server maps face → World ID → wallet, and the agent pays.

**Rejected after talking to the World team.** It permanently links a person's face to their financial identity. Anyone with the glasses could look at a stranger and see their balance and history, which defeats the anonymity World ID is built for.

## 2. Things World ID does and doesn't do
- World ID proves a **unique human**. It does not identify faces, reveal wallets or authorise payments.
- The proof reveals no identity, and its nullifier is scoped per app and action.
- World's Face Authentication checks the holder against their own Orb enrolment *inside World's system*. **It gives apps no face template**, so it can't power "recognise this person on the street".
- Never collect iris images or try to recreate World's verification.

## 3. Intermediate designs (rejected)
| Idea | Why rejected |
|---|---|
| Central DB of consenting users' face templates | It's a honeypot: one breach exposes every face↔payment link. Consent doesn't fix that. |
| Escrow contract between face and wallet | It only moves the mapping into the contract. |
| Face → stealth meta-address on our backend (ERC-5564) | The backend can still link every one-time address to the same face. |
| BLE discovery to find the person's phone | BLE signal strength can't tell which phone belongs to the face you're looking at. |
| Optical flash pairing (phone screen blinks) | Fragile, and the phone has to be visible. |
| Payer sends to the recipient's stealth meta-address (standard ERC-5564 sender flow) | The payer learns a stable meta-address and can link all their payments to one person. It also needs public announcements. |

## 4. Final design (the core insight)
- **Match on the recipient's own device.** The payer sends a *sealed* face embedding to nearby enrolled phones. Each phone compares it only with its own owner's template, and only the match replies.
- **The face is a pointer, not an identifier.** No face database exists.
- **Bonus from this:** a spoofed face (a photo held up) can only send money *to the real owner*.
- **Anonymous credential (BBS)** instead of identity. The issuer signs one card per World-verified human (nullifier-gated). Each presentation is a fresh, unlinkable zero-knowledge proof, bound to nonce + destination + chain + token + amount.
- **The recipient generates every one-time destination itself**, so the payer never sees anything stable.
- **QR code stays as the fallback** when there are zero or several responders.

## 5. Privacy dial (payer / recipient / amount)
| Level | What it hides | Tech | Status |
|---|---|---|---|
| 1 Lite | recipient | recipient-generated ERC-5564 address + gas drop | build first |
| 2 Full | payer + recipient + amount | Railgun 0zk→0zk via EF Kohaku (`@kohaku-eth/railgun`, Sepolia) | build if Lite is solid by Fri afternoon |
| Roadmap | compliant shielding | Privacy Pools (0xbow, EF Kohaku): payer funds from an association-set-approved pool | mention in pitch only |

Rejected for payments:
- **Tornado Cash.** US sanctions on the protocol were lifted in Mar 2025, but the Roman Storm retrial is pending (Apr 2027), so it looks bad with World and EF as sponsors. It also only takes fixed denominations, which can't express "2 USDC".
- **Fhenix FHE.** CoFHE went to mainnet on 21 Oct 2026 and hides amounts, but Railgun already hides amount + payer + recipient. It also isn't a sponsor and adds a decryption-network trust assumption.

## 6. Payer-side privacy leaks we acknowledged
- In Lite mode, the payer's wallet is public. Full mode fixes this.
- Recipients scanning their addresses leak them to the RPC provider. Fix: route reads through **Anon-RPC** (deferred to the roadmap, see §9; disclose it in the README).
- Face path (pay v2): the embedding of whoever the wearer looks at is sealed to **every recipient online on the relay** (the relay has no notion of "nearby"), as soon as the face is locked, before the amount is spoken. Each phone compares and discards it, but a modified client could keep embeddings, and SFace embeddings can be partly inverted toward a face. This applies to bystanders who never joined CPay. **Disclose this.** Roadmap: the relay forwards face probes only to recipients that present a BBS proof at hello, plus per-payer rate limits.

## 7. Stack decisions
- **One web app (Next.js PWA), not React Native.** RN's Hermes engine has no WebAssembly, and BBS + ONNX are WASM. The browser also gives camera, ONNX (onnxruntime-web) and WebSockets with no native code.
- **WebSocket relay for the demo**; BLE is roadmap (Web Bluetooth can't advertise from phones).
- **ESP32 does hardware only.** Heavy work (vision embedding, agent, chain) runs on the payer's laptop/phone via a small bridge.
- **Payments on Ethereum Sepolia.** The ERC-5564 contracts, Railgun/Kohaku and Circle USDC are all there.
- **The AI proposes, a deterministic policy engine decides, keys stay local.** 0G is "the brain, not the spinal cord". The LLM never holds keys. The agent *runtime* (plain code) holds the agent wallet key; see §11.

## 8. Sponsor decisions
- **Chosen (3 partner slots):** World (IDKit + Agent Pass), 0G (Physical AI + Private Computer), EF (Best CROPS App).
- **Dropped:**
  - Whitechain: its tracks require USDT on Whitechain Sepolia, which our privacy stack isn't on.
  - ENS: public names deanonymise recipients.
  - Uniswap / Arc / Hedera / Arkiv / 1inch / Chainlink / Definitive: no real fit.
  - Base: not a prize sponsor at Mumbai.

## 9. Scope cuts for a Friday-night finish (decided Thu 5 Nov)
- **Internal deadline: Fri 6 Nov 23:59 IST**, 9 hours before the official one.
- **World + 0G are the critical path.** EF is entered for **Best CROPS App** only. That's mostly README + discipline (no trackers, keys on the device).
- **Anon-RPC: deferred.** We can only win one EF prize, and CROPS is the target. A Sepolia network does exist (Sphinx over KPS), so it's an easy roadmap item.
- **Railgun Full mode: roadmap.** Kohaku's Railgun package is alpha, its Sepolia demo covers only shield/unshield, and private transfers need extra circuit artifacts. In Q&A, say "the next step on the privacy dial".
- **0G iAI sign-in bonus: optional.** It only works on localhost ports 3000/3001/5173; try it only if everything else is done.

## 10. Stack decisions (details in `STACK.md`)
> **Partly superseded by §12:** SQLite → Supabase; payer secrets in route handlers → no user secrets on any server; models are chosen by the teammate via env.
- **No smart contracts.** Lite mode is an ERC-20 transfer + gas drop to a recipient-generated EOA. Nothing to deploy, audit or debug under time pressure.
- **Payer secrets live in Next route handlers** (`apps/web/app/api/*`): the 0G router key, the 0G Storage key and the Agent Pass client secret. These run on the payer's own machine or deploy, not on our issuer.
- **Agent Pass is validated by the payer's server, not the issuer**, so the issuer never learns a payment happened (invariant 3).
- **The issuer is Hono + SQLite.** One table with a UNIQUE constraint is all it needs; Postgres would be overkill.
- **BBS library: `@docknetwork/crypto-wasm-ts`** (Apache-2.0, Rust → WASM, runs in Node and the browser). If blind issuance blocks progress, fall back to plain issuance and disclose that the issuer sees `s`.
  - **Why:** it's the maintained JS-reachable library that does **blind issuance** (the issuer signs a commitment to `s` without seeing it). Without blind issuance the issuer could impersonate any holder, which weakens "the issuer learns nothing".
  - It also gives unlinkable selective-disclosure proofs with a bound nonce/context, which is where `bindingDigest` goes. It has been used in production credential systems (Dock), so we compose a library instead of writing crypto.
  - **Rejected:** `@mattrglobal/bbs-signatures` (old BBS+ draft, no blind issuance, unmaintained); `@digitalbazaar/bbs-signatures` (clean IETF BBS but no blind issuance); our own on `@noble/curves` (hand-rolled crypto).
  - **Cost:** a large WASM bundle and a big API. Hide it behind a thin wrapper in `packages/credential`, and prove issue → prove → verify in a Node test before the web app uses it.
- **0G models: `whisper-large-v3` + `glm-5.3`**, both private-mode (TEE, zero retention) on the router.

## 11. Agent wallet + voice loop (decided Thu 5 Nov)
> **Superseded by §12** for key custody (the agent wallet key now lives on each user's phone, not in `/api/pay`), earbuds (paired to the phone) and the recipient path (QR first). The voice-loop rules (push-to-talk, template replies, LLM never picks a destination) still hold.
- **All transfers go through an agent wallet.** It's a dedicated Sepolia EOA the payer tops up with a small budget. The payer's main wallet never connects to CPay.
  - Why: the blast radius is bounded by the balance.
  - Why: it's the natural "agent with a spend cap" story for World Agent Pass and 0G Physical AI.
  - Why: no wallet pop-ups mid-conversation.
- **Who holds the key:** only `apps/web/app/api/pay` (deterministic server code on the payer laptop).
  - The LLM output is one validated input (`{amount, token}`). It never sees the key and can't choose the destination; only a verified claim can.
- **Signing gate, in order:**
  1. zod-valid intent from 0G
  2. policy pass (per-payment cap, daily cap, allow-list, balance)
  3. if over a cap, a single-use World Agent Pass approval bound to `{sessionId, amount, token}`
  4. exactly one verified BBS claim bound by `bindingDigest`
  5. the spoken confirm code (§13; was a physical CONFIRM press)
- **Caps are off-chain for now.** On-chain limits (smart account + session key/allowance) are roadmap, because they'd add contracts.
- **Voice runs on 0G end to end:**
  - ears = `whisper-large-v3` (private)
  - brain = `glm-5.3` (private)
  - voice = 0G TTS `POST /v1/audio/speech`
  - It all runs on 0G credits through our router key. That puts 0G inside the decision loop (Physical AI) and in the main flow with request IDs (Private Computer).
- **Spoken replies are templates, not LLM text.** "Sure, I'll initiate a 2 USDC payment" / "Approval needed on your phone" / "Paid" / "Cancelled" / "No verified recipient" / "Brain offline, payments paused". Why:
  - the agent can never *say* it paid when it didn't
  - TTS isn't offered in private mode, so it should only see harmless template text
- **Push-to-talk, not an always-on wake word.** Holding CAPTURE on the glasses records the earbud mic. "Hey Pay" is just part of the phrase. Always-on listening would stream ambient audio to 0G (a privacy and credit cost). A local wake word is roadmap.
- **"Pay X" always means the person you're looking at.** We never resolve names: there's no name → wallet directory, by design. If the transcript contains a name, the agent ignores it; the face in view plus the matching phone decides the recipient.
- **Earbuds, not a glasses mic.** Bluetooth earbuds paired to the payer laptop give better audio and a speaker for free. The glasses keep the camera, OLED and buttons. A glasses mic is an optional backup.

## 12. Product architecture (decided Fri 6 Nov) — current
**Goal: a real multi-user product, not a single-payer demo.** Everyone uses the same PWA wallet; anyone can receive; pay unlocks when the user's own glasses are paired and online.

- **No user key on any server.** A server-held agent key works for exactly one payer: with many users it means either everyone spends *our* money, or we custody everyone's keys. Custody makes us a honeypot (one breach drains everyone), breaks the CROPS "S" line and invariant 1. So every key is derived on the phone and signing happens on the phone.
- **Passkey (WebAuthn PRF) as the root of all keys.** No seed phrase, no MetaMask needed, backed up by the platform's synced passkeys, works in an installed PWA. Fallback: random root + encrypted export. Rejected for now: smart account + on-chain session-key caps (ERC-4337/7710). It's the right long-term answer (caps enforced on-chain) but too many new parts for the deadline. **Roadmap.**
- **Deterministic BBS holder secret + blinding from the passkey**, so a new phone re-derives the same commitment and the issuer can re-issue the card for the same nullifier without allowing a second identity.
- **Agent Pass binds to the user's World ID**: link once (phone keeps `sha256(sub)`), then every over-cap approval must carry the same `sub`. A stolen unlocked phone can't self-approve. The server issues an Ed25519-signed, single-use approval token and stores nothing.
- **Glasses connect to a hub on Render, not a laptop.** Boards join the user's phone hotspot and dial `wss://cpay-hub`. A phone browser can't host a server, and an HTTPS page can't open plain local sockets, so a public hub is the only laptop-free design. Cost: frames transit our hub (memory only, not stored). **Disclosed**; end-to-end encryption (board ↔ phone key from pairing) is roadmap.
- **Two boards = one provisioned unit**, paired to a phone with a 6-character OLED code. Wi-Fi via a captive portal, no passwords in firmware.
- **QR first, face later.** Plain address / EIP-681 QRs pay directly (public, labelled "not verified"); the **CPay QR** (relay peer + key) gives a one-time address + World proof (private, verified) and is the default on Receive. The face path reuses the same stream and claim, as a stretch goal.
- **Deployed on Render** (finalist requirement): `cpay-web`, `cpay-hub`, `cpay-relay`, `cpay-issuer`; free plan + a 14-min keep-alive cron.
- **Supabase (Postgres) instead of SQLite**, server-side only, RLS on with no policies, three tables (nullifiers, glasses_units, zg_evidence). It's plain Postgres, so it's self-hostable.
- **0G credits from our key pay for every user** for now, gated by a hub ticket (only paired-glasses owners) and rate-limited. Per-user 0G accounts (iAI sign-in) are roadmap.
- **Episodes are encrypted on the phone** with a passkey-derived key; the server only uploads ciphertext to 0G Storage. 0G evidence (request IDs, receipts) is stored in `zg_evidence` and shown on a public `/evidence` page, because 0G asked to see it and Render has no persistent disk.
- **0G models are the teammate's choice** (env). Note: on 5 Nov `glm-5.3` had no private-mode provider; the private-inference claim must match the chosen model.
- **Payments on Base Sepolia (chain 84532), not Ethereum Sepolia.** ~2 s blocks instead of ~12 s (the "Paid" moment lands right after CONFIRM), cheaper gas, Circle USDC `0x036CbD53842c5426634e7929541eC2318f3dCF7e`. Nothing of ours is chain-specific (no contracts; viem transfers; one-time addresses generated locally). Cost: Railgun via Kohaku (roadmap) only demos on Ethereum Sepolia. QRs for any other chain are rejected.
- **Why Circle USDC:** we only use the USDC ERC-20 contract Circle deploys on testnets and its public faucet. No Circle account, API or SDK, so Circle learns nothing about our users. Using the real USDC contract (not a token we deploy) keeps "pay 2 USDC" honest and means standard wallets show the balance.


## 13. No buttons: tap to scan, spoken confirm code (decided Fri 6 Nov) — current
- **The glasses have no buttons.** Breadboard buttons were unreliable, and soldering them onto glasses is fragile. The glasses are one ESP32-CAM driving the OLED; a DevKit (chip held in reset) is the USB-C power input and the serial port.
- **Start = a tap on the phone ("Scan").** A wake word would need an always-on mic; doing that privately means on-device keyword spotting (roadmap). Sending ambient audio to 0G is never acceptable.
- **Scan first, then speak.** The camera runs only until a QR is read (max 30 s, +3 s to re-aim after a miss, one tap to retry), so it sees as little as possible. The amount is spoken after the destination is locked.
- **Confirm = "confirm" + a one-time 2-digit code shown only on the wearer's OLED.** A bare "confirm" could come from a bystander, a video or the amount recording. The code proves the wearer saw this exact payment. 0G only transcribes (`/api/transcribe`); deterministic code on the phone compares the transcript; anything else cancels. Tap fallback after two misses.
- **One board instead of two.** Without buttons the second board only drove the OLED; the CAM drives it on IO14/IO15. One firmware, one Wi-Fi connection, a simpler hub (one device per unit).
- Rejected: voice-only "confirm" without a code (bystander risk); an LLM judging yes/no (breaks invariant 7); always-on wake word now (privacy + time); keeping buttons (unreliable hardware).

## 14. TTS on a separate standard-mode key (decided Fri 6 Nov) — current
- **TTS uses a separate standard-mode key; only fixed template text (amount, token) reaches the provider; the confirm code never does.**
- Why: our router key is pinned to private mode, and no TTS model has a private provider, so `/api/speak` failed with `trust_mode_mismatch`. A second key (`ZG_TTS_API_KEY`) is used for `speak()` only; STT and intent stay on the private key in private mode (enforced in the client by call kind, tested).
- The confirm templates say "Say confirm and the code on your display." The code is shown only on the OLED (invariant 7). `/api/speak` rejects a `code` field.
- TTS evidence is recorded honestly as `standard` / `standard_no_tee`. Voice stays best-effort: OLED + screen are authoritative.
- Rejected: TTS on the private key (no provider); speaking the code (a standard-mode provider would see it, and a bystander would hear it); on-device TTS (no time; roadmap).

## 15. Drop hackathon-only sponsor pieces (decided 18 Dec 2026) — current
- **Removed:** 0G Storage episode logs, the `zg_evidence` table with `/api/evidence` and the Evidence page, the 0G receipt-signature checker, and World Agent Pass.
- Why: each was added to meet an ETHGlobal Mumbai prize requirement, not because the product needs it. The episode log was never read back (the app had already stopped uploading it), the evidence table was proof for judges, and Agent Pass sent the user through a third-party sign-in for something the phone can check itself.
- **Over a cap, the phone now asks for the wallet's passkey again** (`verifyOwner` in `packages/wallet`): user verification, PRF, re-derive the keys, and require the same agent wallet. Raising a cap asks too. Nothing leaves the phone, no server keeps state, and a stolen unlocked phone still can't pay over a cap without the device unlock. A local-mode wallet (no PRF passkey) can't approve over-cap payments; lower the amount or the cap instead.
- 0G calls still log one line with the request ID (IDs only) and store nothing. With `zg_evidence` gone, the web app has no database at all; Supabase keeps only `nullifiers` and `glasses_units`.
- Kept: World ID + BBS cards (the relay and every CPay QR / face proof depend on them) and the 0G router for voice. Replacing either changes how the product works, so it is a separate decision.
- Rejected: keeping Agent Pass as an option (two approval paths to maintain and review for one job).
