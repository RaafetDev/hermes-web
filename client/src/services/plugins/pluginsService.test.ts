import {describe,expect,it,vi} from "vitest";
import {ServerEndpoint} from "../network/serverEndpoint";
import {HermesPluginsService,type PluginGateway} from "./pluginsService";
import type {MobileGatewayMethod} from "../gateway/methods";
const endpoint=ServerEndpoint.parse("https://dashboard.test/proxy/");
const json=(v:unknown)=>new Response(JSON.stringify(v),{status:200,headers:{"content-type":"application/json"}});
describe("HermesPluginsService",()=>{
 it("uses source-defined plugin REST routes and profile scope",async()=>{
  const f=vi.fn<typeof fetch>().mockResolvedValueOnce(json({plugins:[{name:"a"}]})).mockResolvedValueOnce(json({entries:[{name:"b"}]})).mockResolvedValueOnce(new Response(null,{status:204})).mockResolvedValueOnce(json({ok:true})).mockResolvedValueOnce(new Response(null,{status:204})).mockResolvedValueOnce(new Response(null,{status:204})).mockResolvedValueOnce(new Response(null,{status:204})).mockResolvedValueOnce(new Response(null,{status:204})).mockResolvedValueOnce(new Response(null,{status:204}));
  const gateway:PluginGateway={sendRpc:async <T>()=>({} as T)};
  const s=new HermesPluginsService({endpoint,authentication:{mode:"cookie"},profile:"work",fetcher:f,gateway:()=>gateway});
  await s.getPlugins();await s.getCatalog();await s.install({identifier:"https://git/repo",enable:true});await s.update("plugin/name",true);await s.enable("p");await s.disable("p");await s.rescan();await s.setVisibility("p",true);await s.saveProviders({memory_provider:"",context_engine:"compressor"});
  expect(f.mock.calls.map(c=>new URL(String(c[0])).pathname)).toEqual(["/proxy/api/dashboard/plugins/hub","/proxy/api/dashboard/plugins/catalog","/proxy/api/dashboard/agent-plugins/install","/proxy/api/dashboard/agent-plugins/plugin%2Fname/update","/proxy/api/dashboard/agent-plugins/p/enable","/proxy/api/dashboard/agent-plugins/p/disable","/proxy/api/dashboard/plugins/rescan","/proxy/api/dashboard/plugins/p/visibility","/proxy/api/dashboard/plugin-providers"]);
  expect(f.mock.calls.map(c=>new URL(String(c[0])).searchParams.get("profile"))).toEqual(["work",null,null,null,null,null,null,"work","work"]);
  expect(JSON.parse(String(f.mock.calls[3]![1]?.body))).toEqual({accept_capabilities:true});expect(JSON.parse(String(f.mock.calls[7]![1]?.body))).toEqual({hidden:true});
 });
 it("uses plugins.manage RPC actions and their exact parameters",async()=>{
  const calls:Array<Record<string,unknown>>=[];
  const gateway:PluginGateway={sendRpc:async <T>(_method:MobileGatewayMethod,_params:Record<string,unknown>={})=>{const p=_params as Record<string,unknown>;calls.push(p);let result:unknown;if(p.action==="list")result={plugins:[{name:"p"}]};else if(p.action==="auto_update")result={auto_apply:true,check_hours:24};else if(p.action==="remove")result={ok:true};else if(p.action==="settings")result={ok:true,written:["x"]};else result={results:[]};return result as T;}};
  const s=new HermesPluginsService({endpoint,authentication:{mode:"cookie"},gateway:()=>gateway});
  await expect(s.listManageRows()).resolves.toMatchObject([{name:"p"}]);await s.remove("p");await s.saveSettings("p",{enabled:true});await s.updateAll();await s.getAutoUpdate();await s.setAutoUpdate(false);
  expect(calls).toEqual([{action:"list"},{action:"remove",name:"p"},{action:"settings",key:"p",values:{enabled:true}},{action:"update_all"},{action:"auto_update"},{action:"auto_update",enable:false}]);
 });
});
