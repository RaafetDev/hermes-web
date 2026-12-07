import { HermesHttpClient,type HermesHttpClientOptions,type RestAuthentication } from "../http/httpClient";
import type { ManagedDirectoryCreate,ManagedFileActionResponse,ManagedFileDelete,ManagedFileRead,ManagedFilesListResponse } from "@hermes-web/shared/types";
export interface HermesFilesServiceOptions { endpoint:HermesHttpClientOptions["endpoint"]; authentication:RestAuthentication; customHeaders?:Readonly<Record<string,string>>; fetcher?:typeof fetch; }
export class HermesFilesService {
 private readonly client:HermesHttpClient;
 constructor(options:HermesFilesServiceOptions){this.client=new HermesHttpClient(options);}
 list(path?:string):Promise<ManagedFilesListResponse>{const q=new URLSearchParams();if(path)q.set("path",path);const query=q.toString();return this.client.request("api/files"+(query?"?"+query:""));}
 read(path:string):Promise<ManagedFileRead>{const q=new URLSearchParams({path});return this.client.request("api/files/read?"+q.toString());}
 createDirectory(body:ManagedDirectoryCreate):Promise<ManagedFileActionResponse>{return this.client.request("api/files/mkdir",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});}
 upload(path:string,file:File,overwrite=true):Promise<ManagedFileActionResponse>{if(file.size>100*1024*1024)throw new RangeError("Selected file exceeds the 100 MiB upload limit");const body=new FormData();body.append("path",path);body.append("overwrite",String(overwrite));body.append("file",file,file.name);return this.client.request("api/files/upload-stream",{method:"POST",body});}
 delete(body:ManagedFileDelete):Promise<ManagedFileActionResponse>{return this.client.request("api/files",{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});}
}
