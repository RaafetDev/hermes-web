import {mobileGatewayMethods,type MobileGatewayMethod} from "../gateway/methods";
import type {DiscoveredRepo,DiscoveredReposResponse,ProjectFolder,ProjectInfo,ProjectsListResponse} from "@hermes-web/shared/types";
export interface ProjectsGateway {sendRpc<T=unknown>(method:MobileGatewayMethod,params?:Record<string,unknown>):Promise<T>; }
export interface HermesProjectsServiceOptions {gateway:()=>ProjectsGateway|null;}
export class HermesProjectsService {
 private readonly gateway:()=>ProjectsGateway|null;
 constructor(options:HermesProjectsServiceOptions){this.gateway=options.gateway;}
 private rpc<T>(method:MobileGatewayMethod,params:Record<string,unknown>={}):Promise<T>{const g=this.gateway();if(!g)throw new Error("Gateway connection is not ready");return g.sendRpc<T>(method,params);}
 async list():Promise<ProjectInfo[]>{const r=await this.rpc<ProjectsListResponse>(mobileGatewayMethods.PROJECTS_LIST);return r.projects??[];}
 async discoveredRepos():Promise<DiscoveredRepo[]>{try{const r=await this.rpc<DiscoveredReposResponse>(mobileGatewayMethods.PROJECTS_DISCOVER_REPOS);return r.repos??[];}catch{return [];}}
 create(name:string,folder?:string|null,color?:string|null):Promise<unknown>{const p:Record<string,unknown>={name};if(folder)p.folders=[folder];if(color)p.color=color;return this.rpc(mobileGatewayMethods.PROJECTS_CREATE,p);}
 update(id:string,name:string,description:string,color?:string|null):Promise<unknown>{return this.rpc(mobileGatewayMethods.PROJECTS_UPDATE,{id,name,description,color:color??""});}
 setArchived(id:string,archived:boolean):Promise<unknown>{return this.rpc(mobileGatewayMethods.PROJECTS_ARCHIVE,archived?{id}:{id,restore:true});}
 delete(id:string):Promise<unknown>{return this.rpc(mobileGatewayMethods.PROJECTS_DELETE,{id});}
 addFolder(id:string,path:string):Promise<unknown>{return this.rpc(mobileGatewayMethods.PROJECTS_ADD_FOLDER,{id,path});}
 removeFolder(id:string,path:string):Promise<unknown>{return this.rpc(mobileGatewayMethods.PROJECTS_REMOVE_FOLDER,{id,path});}
 setPrimaryFolder(id:string,path:string):Promise<unknown>{return this.rpc(mobileGatewayMethods.PROJECTS_SET_PRIMARY,{id,path});}
}
