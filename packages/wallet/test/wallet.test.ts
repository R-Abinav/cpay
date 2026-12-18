// Local-mode wallet lifecycle in Node (no WebAuthn here, so createWallet falls back to "local").
// The passkey/PRF path needs a real browser + authenticator and is tested by hand on the phone.
import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { privateKeyToAccount } from "viem/accounts";
import {
  createWallet,
  currentWallet,
  deriveKeys,
  exportBackup,
  forgetWallet,
  hasWallet,
  importBackup,
  lock,
  prfSupported,
  unlock,
  verifyOwner,
} from "../src/index.js";
import { _resetStorageForTests, kvSet } from "../src/storage.js";

describe("wallet (local mode)", () => {
  beforeEach(async () => {
    await _resetStorageForTests();
    globalThis.indexedDB = new IDBFactory();
    lock();
  });

  it("reports no PRF without WebAuthn", async () => {
    expect(await prfSupported()).toBe(false);
  });

  it("creates, unlocks to the same address, and forgets", async () => {
    expect(await hasWallet()).toBe(false);
    const w = await createWallet({ rpId: "localhost" });
    expect(w.mode).toBe("local");
    expect(w.address).toBe(w.account.address);
    expect(await hasWallet()).toBe(true);
    lock();
    expect(currentWallet()).toBeNull();
    const again = await unlock({ rpId: "localhost" });
    expect(again.address).toBe(w.address);
    expect(again.keys).toEqual(w.keys);
    await forgetWallet();
    expect(await hasWallet()).toBe(false);
    await expect(unlock({ rpId: "localhost" })).rejects.toThrow();
  });

  it("signs locally with the derived account", async () => {
    const w = await createWallet({ rpId: "localhost" });
    const sig = await w.account.signMessage({ message: "cpay" });
    expect(sig).toMatch(/^0x[0-9a-f]{130}$/);
  });

  it("exports and imports an encrypted backup", async () => {
    const w = await createWallet({ rpId: "localhost" });
    const backup = await exportBackup("correct horse battery", { scryptN: 2 ** 10 });
    expect(backup).not.toContain(w.keys.agentPrivateKey.slice(2));
    await forgetWallet();
    await expect(importBackup(backup, "wrong passphrase")).rejects.toThrow(/passphrase/);
    const restored = await importBackup(backup, "correct horse battery");
    expect(restored.address).toBe(w.address);
    lock();
    expect((await unlock({ rpId: "localhost" })).address).toBe(w.address);
  });

  it("refuses a short passphrase", async () => {
    await createWallet({ rpId: "localhost" });
    await expect(exportBackup("short")).rejects.toThrow();
  });

  it("verifyOwner refuses a local-mode wallet: there is no passkey to ask", async () => {
    const w = await createWallet({ rpId: "localhost" });
    await expect(verifyOwner({ rpId: "localhost", address: w.address })).rejects.toThrow(/local mode/);
  });
});

// verifyOwner in passkey mode, with a stand-in authenticator: TEST FIXTURE ONLY. It returns a fixed PRF
// output, so this checks our side (prompt options, same-wallet check, session untouched), not WebAuthn itself.
describe("verifyOwner (passkey mode)", () => {
  const PRF = new Uint8Array(32).fill(9);
  let asked: CredentialRequestOptions[];

  function fakeAuthenticator(prf: Uint8Array | null) {
    asked = [];
    Object.defineProperty(globalThis, "PublicKeyCredential", { configurable: true, value: class {} });
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        credentials: {
          get: async (o: CredentialRequestOptions) => {
            asked.push(o);
            return { getClientExtensionResults: () => ({ prf: prf ? { results: { first: prf.slice().buffer } } : {} }) };
          },
        },
      },
    });
  }

  beforeEach(async () => {
    await _resetStorageForTests();
    globalThis.indexedDB = new IDBFactory();
    lock();
    await kvSet("wallet.mode", "passkey");
    await kvSet("wallet.credentialId", "AQID");
  });
  afterEach(() => {
    Reflect.deleteProperty(globalThis, "navigator");
    Reflect.deleteProperty(globalThis, "PublicKeyCredential");
  });

  const ownerAddress = () => privateKeyToAccount(deriveKeys(PRF.slice()).agentPrivateKey).address;

  it("passes when the passkey re-derives the same wallet, asking with user verification", async () => {
    fakeAuthenticator(PRF);
    await expect(verifyOwner({ rpId: "localhost", address: ownerAddress().toLowerCase() })).resolves.toBeUndefined();
    expect(asked).toHaveLength(1);
    expect(asked[0]!.publicKey!.userVerification).toBe("required");
    expect(currentWallet()).toBeNull(); // a check, not an unlock: the session is left as it was
  });

  it("fails when a different passkey answers", async () => {
    fakeAuthenticator(new Uint8Array(32).fill(1));
    await expect(verifyOwner({ rpId: "localhost", address: ownerAddress() })).rejects.toThrow(/different passkey/);
  });

  it("fails when the passkey returns no PRF output", async () => {
    fakeAuthenticator(null);
    await expect(verifyOwner({ rpId: "localhost", address: ownerAddress() })).rejects.toThrow(/no PRF/);
  });
});
