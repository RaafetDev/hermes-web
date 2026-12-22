/** @vitest-environment jsdom */
import { createApp, defineComponent, h, nextTick } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CreateProfileRequest, ProfileInfo } from "@hermes-web/shared/types";
import type { HermesProfileService } from "../../services/profiles/profileService";
import type { HermesModelService } from "../../services/models/modelService";
import type { HermesSkillsService } from "../../services/skills/skillsService";
import ProfileBuilderView from "./ProfileBuilderView.vue";

const mounts: Array<{ unmount: () => void; host: HTMLElement }> = [];

async function settle(): Promise<void> {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}

async function waitForText(host: HTMLElement, text: string): Promise<void> {
  await vi.waitFor(() => expect(host.textContent).toContain(text));
}

function setInput(host: HTMLElement, placeholder: string, value: string): void {
  const input = [...host.querySelectorAll<HTMLInputElement>("input")].find(item => item.placeholder === placeholder);
  if (!input) throw new Error("Missing input: " + placeholder);
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
  if (setter) setter.call(input, value); else input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
}

afterEach(() => {
  for (const mount of mounts.splice(0)) {
    mount.unmount();
    mount.host.remove();
  }
});

describe("ProfileBuilderView", () => {
  it("creates a profile from the five-step identity, model, skills and MCP flow", async () => {
    const request = vi.fn().mockResolvedValue({ name: "studio-agent" } as ProfileInfo);
    const service = { createProfile: request } as unknown as HermesProfileService;
    const modelService = {
      getModelOptions: vi.fn().mockResolvedValue({ providers: [] })
    } as unknown as HermesModelService;
    const skillsService = {
      getSkills: vi.fn().mockResolvedValue([]),
      searchHub: vi.fn().mockResolvedValue({ results: [] })
    } as unknown as HermesSkillsService;
    const host = document.createElement("div");
    document.body.append(host);
    const Root = defineComponent({
      setup: () => () => h(ProfileBuilderView, {
        service, modelService, skillsService
      })
    });
    const app = createApp(Root);
    app.mount(host);
    mounts.push({ unmount: () => app.unmount(), host });
    await vi.waitFor(() => expect(host.querySelector<HTMLInputElement>('input[placeholder="my-agent-profile"]')).not.toBeNull());

    setInput(host, "my-agent-profile", "studio-agent");
    await settle();
    const next = () => [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.trim() === "Next")!;
    await vi.waitFor(() => expect(next().disabled).toBe(false));
    next().click();
    await waitForText(host, "Model configuration");

    next().click();
    await waitForText(host, "Skills");

    next().click();
    await waitForText(host, "MCP servers");
    const transport = host.querySelector<HTMLSelectElement>(".profile-builder-mcp-form select");
    if (!transport) throw new Error("Missing MCP transport selector");
    expect(transport.value).toBe("sse");
    expect([...transport.options].map(option => option.value)).toEqual(["stdio", "sse"]);
    transport.value = "stdio";
    transport.dispatchEvent(new Event("change", { bubbles: true }));
    await settle();
    setInput(host, "my-server", "local-tools");
    setInput(host, "npx", "npx");
    setInput(host, "-y, package-name", "-y, @example/mcp");
    await settle();
    [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.trim() === "Add MCP server")!.click();
    await settle();

    next().click();
    await waitForText(host, "Review");
    [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.trim() === "Create profile")!.click();
    await settle();

    const body = request.mock.calls[0]![0] as CreateProfileRequest;
    expect(body).toEqual({
      name: "studio-agent",
      description: null,
      provider: null,
      model: null,
      mcp_servers: [{
        name: "local-tools",
        transport: "stdio",
        url: null,
        command: "npx",
        args: ["-y", "@example/mcp"]
      }],
      keep_skills: null,
      hub_skills: null,
      no_skills: null
    });
    expect(modelService.getModelOptions).toHaveBeenCalledTimes(1);
    expect(skillsService.getSkills).toHaveBeenCalledTimes(1);
  });

  it("submits the selected installed skills through the keep_skills contract", async () => {
    const request = vi.fn().mockResolvedValue(undefined);
    const service = { createProfile: request } as unknown as HermesProfileService;
    const modelService = {
      getModelOptions: vi.fn().mockResolvedValue({ providers: [] })
    } as unknown as HermesModelService;
    const skillsService = {
      getSkills: vi.fn().mockResolvedValue([
        { name: "memory", description: "Persistent memory" },
        { name: "web-search", description: "Search the web" }
      ]),
      searchHub: vi.fn().mockResolvedValue({ results: [] })
    } as unknown as HermesSkillsService;
    const host = document.createElement("div");
    document.body.append(host);
    const Root = defineComponent({
      setup: () => () => h(ProfileBuilderView, { service, modelService, skillsService })
    });
    const app = createApp(Root);
    app.mount(host);
    mounts.push({ unmount: () => app.unmount(), host });
    await vi.waitFor(() => expect(host.querySelector<HTMLInputElement>('input[placeholder="my-agent-profile"]')).not.toBeNull());

    setInput(host, "my-agent-profile", "curated-agent");
    await settle();
    const next = () => [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.trim() === "Next")!;
    await vi.waitFor(() => expect(next().disabled).toBe(false));
    next().click();
    await waitForText(host, "Model configuration");
    next().click();
    await waitForText(host, "Skills");

    const defaultSkillsToggle = host.querySelector<HTMLInputElement>('input[type="checkbox"]');
    if (!defaultSkillsToggle) throw new Error("Missing default-skills toggle");
    defaultSkillsToggle.click();
    await settle();

    const memoryToggle = [...host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')]
      .find(input => input.parentElement?.textContent?.includes("memory"));
    if (!memoryToggle) throw new Error("Missing installed memory skill checkbox");
    memoryToggle.click();
    await settle();

    next().click();
    await waitForText(host, "MCP servers");
    next().click();
    await waitForText(host, "Review");
    [...host.querySelectorAll<HTMLButtonElement>("button")]
      .find(button => button.textContent?.trim() === "Create profile")!
      .click();
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));

    const body = request.mock.calls[0]![0] as CreateProfileRequest;
    expect(body).toEqual({
      name: "curated-agent",
      description: null,
      provider: null,
      model: null,
      mcp_servers: null,
      keep_skills: ["memory"],
      hub_skills: null,
      no_skills: true
    });
  });

  it("uses SSE by default and submits the SSE URL without stdio fields", async () => {
    const request = vi.fn().mockResolvedValue(undefined);
    const service = { createProfile: request } as unknown as HermesProfileService;
    const modelService = {
      getModelOptions: vi.fn().mockResolvedValue({ providers: [] })
    } as unknown as HermesModelService;
    const skillsService = {
      getSkills: vi.fn().mockResolvedValue([]),
      searchHub: vi.fn().mockResolvedValue({ results: [] })
    } as unknown as HermesSkillsService;
    const host = document.createElement("div");
    document.body.append(host);
    const Root = defineComponent({
      setup: () => () => h(ProfileBuilderView, { service, modelService, skillsService })
    });
    const app = createApp(Root);
    app.mount(host);
    mounts.push({ unmount: () => app.unmount(), host });
    await vi.waitFor(() => expect(host.querySelector<HTMLInputElement>('input[placeholder="my-agent-profile"]')).not.toBeNull());

    setInput(host, "my-agent-profile", "remote-agent");
    await settle();
    const next = () => [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.trim() === "Next")!;
    await vi.waitFor(() => expect(next().disabled).toBe(false));
    next().click();
    await waitForText(host, "Model configuration");
    next().click();
    await waitForText(host, "Skills");
    next().click();
    await waitForText(host, "MCP servers");

    const transport = host.querySelector<HTMLSelectElement>(".profile-builder-mcp-form select");
    expect(transport?.value).toBe("sse");
    expect([...transport!.options].map(option => option.value)).toEqual(["stdio", "sse"]);
    setInput(host, "my-server", "remote-tools");
    setInput(host, "https://example.com/mcp", "https://example.com/sse");
    [...host.querySelectorAll<HTMLButtonElement>("button")]
      .find(button => button.textContent?.trim() === "Add MCP server")!
      .click();
    await settle();

    next().click();
    await waitForText(host, "Review");
    [...host.querySelectorAll<HTMLButtonElement>("button")]
      .find(button => button.textContent?.trim() === "Create profile")!
      .click();
    await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(1));

    const body = request.mock.calls[0]![0] as CreateProfileRequest;
    expect(body.mcp_servers).toEqual([{
      name: "remote-tools",
      transport: "sse",
      url: "https://example.com/sse",
      command: null,
      args: null
    }]);
  });

  it("renders the profile builder workflow in Arabic when selected", async () => {
    const service = { createProfile: vi.fn().mockResolvedValue(undefined) } as unknown as HermesProfileService;
    const modelService = { getModelOptions: vi.fn().mockResolvedValue({ providers: [] }) } as unknown as HermesModelService;
    const skillsService = {
      getSkills: vi.fn().mockResolvedValue([]),
      searchHub: vi.fn().mockResolvedValue({ results: [] })
    } as unknown as HermesSkillsService;
    const host = document.createElement("div");
    document.body.append(host);
    const Root = defineComponent({
      setup: () => () => h(ProfileBuilderView, { service, modelService, skillsService, locale: "ar" })
    });
    const app = createApp(Root);
    app.mount(host);
    mounts.push({ unmount: () => app.unmount(), host });

    await vi.waitFor(() => expect(host.querySelector<HTMLInputElement>('input[placeholder="my-agent-profile"]')).not.toBeNull());
    setInput(host, "my-agent-profile", "arabic-agent");
    await settle();
    expect(host.textContent).toContain("إنشاء ملف Hermes شخصي");
    expect(host.textContent).toContain("الخطوة 1 من 5");
    expect(host.textContent).toContain("اسم الملف الشخصي");
    const next = () => [...host.querySelectorAll<HTMLButtonElement>("button")].find(button => button.textContent?.trim() === "التالي")!;
    await vi.waitFor(() => expect(next().disabled).toBe(false));
    next().click();
    await waitForText(host, "إعداد النموذج");
    next().click();
    await waitForText(host, "المهارات");
    next().click();
    await waitForText(host, "خوادم MCP");
    expect(host.textContent).toContain("إضافة خادم MCP");
  });
});
