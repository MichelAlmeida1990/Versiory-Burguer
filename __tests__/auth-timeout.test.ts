import { describe, expect, it } from "vitest";
import { withAuthTimeout } from "../lib/auth-timeout";

describe("withAuthTimeout", () => {
  it("resolve quando a promessa termina antes do teto", async () => {
    await expect(withAuthTimeout(Promise.resolve("ok"), 1000)).resolves.toBe("ok");
  });
  it("rejeita com erro em português quando trava (modal nunca fica em Processando)", async () => {
    await expect(withAuthTimeout(new Promise(() => {}), 20)).rejects.toThrow(/Tempo esgotado/);
  });
});
