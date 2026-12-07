import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type { EnvVarRevealResponse, HermesToolset, ToolsetActionStatus, ToolsetConfig, ToolsetEnvUpdateResponse, ToolsetPostSetupResponse, ToolsetProviderSelectResponse } from "@hermes-web/shared/types";
export interface HermesToolsetsServiceOptions { endpoint: HermesHttpClientOptions["endpoint"]; authentication: RestAuthentication; customHeaders?: Readonly<Record<string,string>>; fetcher?: typeof fetch; profile?: string|null; }
export class HermesToolsetsService {
 private readonly client: HermesHttpClient;
 constructor(options: HermesToolsetsServiceOptions) { this.client = new HermesHttpClient(options); }
 getToolsets(): Promise<HermesToolset[]> { return this.client.request("api/tools/toolsets"); }
 toggleToolset(name:string,enabled:boolean):Promise<void> { return this.client.request("api/tools/toolsets/"+encodeURIComponent(name),{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({enabled})}); }
 getConfig(name:string):Promise<ToolsetConfig> { return this.client.request("api/tools/toolsets/"+encodeURIComponent(name)+"/config"); }
 selectProvider(name:string,provider:string):Promise<ToolsetProviderSelectResponse> { return this.client.request("api/tools/toolsets/"+encodeURIComponent(name)+"/provider",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({provider})}); }
 saveEnv(name:string,key:string,value:string):Promise<ToolsetEnvUpdateResponse> { return this.client.request("api/tools/toolsets/"+encodeURIComponent(name)+"/env",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({env:{[key]:value}})}); }
 revealEnv(key:string):Promise<EnvVarRevealResponse> { return this.client.request("api/env/reveal",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({key})}); }
 deleteEnv(key:string):Promise<void> { return this.client.request("api/env",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({key})}); }
 runPostSetup(name:string,key:string):Promise<ToolsetPostSetupResponse> { return this.client.request("api/tools/toolsets/"+encodeURIComponent(name)+"/post-setup",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({key})}); }
 getActionStatus(name:string,lines=200):Promise<ToolsetActionStatus> { const q=new URLSearchParams({lines:String(lines)}); return this.client.request("api/actions/"+encodeURIComponent(name)+"/status?"+q.toString()); }
}
