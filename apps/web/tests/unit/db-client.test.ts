import { describe, expect, it } from "vitest";
import { resolveDbDriver } from "@/db/client";

describe("resolveDbDriver", () => {
  it("uses the Neon HTTP driver for Neon hosts", () => {
    expect(resolveDbDriver("postgresql://u:p@ep-x-123.eu-west-2.aws.neon.tech/db", undefined)).toBe(
      "neon-http",
    );
  });

  it("uses node-postgres for other hosts", () => {
    expect(resolveDbDriver("postgresql://u:p@localhost:5432/db", undefined)).toBe("pg");
    expect(resolveDbDriver("not a url", undefined)).toBe("pg");
  });

  it("honours DATABASE_DRIVER", () => {
    expect(resolveDbDriver("postgresql://u:p@localhost/db", "neon-http")).toBe("neon-http");
    expect(resolveDbDriver("postgresql://u:p@x.neon.tech/db", "pg")).toBe("pg");
  });
});
