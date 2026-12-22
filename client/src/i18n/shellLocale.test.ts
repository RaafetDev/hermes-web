import { describe, expect, it } from "vitest";
import { getShellMessage, getShellViewTitle, shellMessages } from "./shellLocale";

describe("shell localization", () => {
  it("provides English and Arabic strings for the same shell keys", () => {
    expect(Object.keys(shellMessages.ar).sort()).toEqual(Object.keys(shellMessages.en).sort());
  });

  it("translates primary navigation and session history", () => {
    expect(getShellMessage("ar", "overview")).toBe("نظرة عامة");
    expect(getShellMessage("ar", "addConnection")).toBe("＋ إضافة اتصال");
    expect(getShellMessage("en", "deleteConnection")).toBe("Delete connection");
    expect(getShellViewTitle("ar", "sessions")).toBe("سجل الجلسات");
    expect(getShellViewTitle("en", "sessions")).toBe("Session history");
  });

  it("falls back to the providers title for unknown views", () => {
    expect(getShellViewTitle("ar", "unknown-view")).toBe("المزوّدون");
  });
});
