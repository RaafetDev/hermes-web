import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import { mobileGatewayMethods, type MobileGatewayMethod } from "../gateway/methods";
import type { AgentPluginRow, HermesPlugin, PluginAutoUpdateState, PluginCatalogEntry, PluginCatalogResponse, PluginHubResponse, PluginInstallRequest, PluginManageSettingsResult, PluginProvidersUpdate, PluginUpdateAllResult, PluginUpdateResult } from "@hermes-web/shared/types";
export interface PluginGateway { sendRpc<T=unknown>(method:MobileGatewayMethod,params?:Record<string,unknown>):Promise<T>; }
export interface HermesPluginsServiceOptions { endpoint:HermesHttpClientOptions["endpoint"]; authentication:RestAuthentication; customHeaders?:Readonly<Record<string,string>>; fetcher?:typeof fetch; profile?:string|null; gateway:()=>PluginGateway|null; }
export class HermesPluginsService {
 private readonly client:HermesHttpClient; private readonly gateway:()=>PluginGateway|null;
 constructor(options:HermesPluginsServiceOptions){this.client=new HermesHttpClient(options);this.gateway=options.gateway;}
 private rpc<T>(params:Record<string,unknown>):Promise<T>{const g=this.gateway();if(!g)throw new Error("Gateway connection is not ready");return g.sendRpc<T>(mobileGatewayMethods.PLUGINS_MANAGE,params);}
 async getPlugins():Promise<PluginHubResponse>{return this.client.request("api/dashboard/plugins/hub");}
 async getCatalog():Promise<PluginCatalogEntry[]>{const r=await this.client.request<PluginCatalogResponse>("api/dashboard/plugins/catalog");return r.entries??[];}
 updateEnvVar(key:string,value:string):Promise<void>{return this.client.request("api/env",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({key,value})});}
 install(body:PluginInstallRequest):Promise<void>{return this.client.request("api/dashboard/agent-plugins/install",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});}
 update(name:string,acceptCapabilities=false):Promise<PluginUpdateResult>{return this.client.request("api/dashboard/agent-plugins/"+encodeURIComponent(name)+"/update",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({accept_capabilities:acceptCapabilities})});}
 enable(name:string):Promise<void>{return this.client.request("api/dashboard/agent-plugins/"+encodeURIComponent(name)+"/enable",{method:"POST"});}
 disable(name:string):Promise<void>{return this.client.request("api/dashboard/agent-plugins/"+encodeURIComponent(name)+"/disable",{method:"POST"});}
 rescan():Promise<void>{return this.client.request("api/dashboard/plugins/rescan");}
 setVisibility(name:string,hidden:boolean):Promise<void>{return this.client.request("api/dashboard/plugins/"+encodeURIComponent(name)+"/visibility",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({hidden})});}
 saveProviders(body:PluginProvidersUpdate):Promise<void>{return this.client.request("api/dashboard/plugin-providers",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});}
 async listManageRows():Promise<AgentPluginRow[]>{const r=await this.rpc<{plugins?:AgentPluginRow[]}>({action:"list"});return r.plugins??[];}
 remove(name:string):Promise<{ok?:boolean;error?:string}>{return this.rpc({action:"remove",name});}
 saveSettings(key:string,values:Record<string,unknown>):Promise<PluginManageSettingsResult>{return this.rpc({action:"settings",key,values});}
 updateAll():Promise<PluginUpdateAllResult>{return this.rpc({action:"update_all"});}
 getAutoUpdate():Promise<PluginAutoUpdateState>{return this.rpc({action:"auto_update"});}
 setAutoUpdate(enabled:boolean):Promise<PluginAutoUpdateState>{return this.rpc({action:"auto_update",enable:enabled});}
}
