<script setup lang="ts">
import {computed,onMounted,ref,watch} from "vue";
import type {DiscoveredRepo,ProjectInfo} from "@hermes-web/shared/types";
import {HermesProjectsService} from "../../services/projects/projectsService";
const props=defineProps<{service:HermesProjectsService;refreshKey?:number}>();
let loadGeneration = 0;
let scopeGeneration = 0;
const projects=ref<ProjectInfo[]>([]),suggestions=ref<DiscoveredRepo[]>([]),loading=ref(false),error=ref(""),notice=ref(""),query=ref(""),filter=ref("active"),busy=ref("");
const editor=ref<{id:string|null;name:string;description:string;color:string|null;folder:string}|null>(null);
const folderProject=ref<ProjectInfo|null>(null),folderPath=ref(""),deleteProject=ref<ProjectInfo|null>(null),saving=ref(false);
const swatches=Array.from({length:12},(_,i)=>"hsl("+i*30+" 68% 58%)");
const isArchived=(p:ProjectInfo)=>p.archived===true||p.archived===1;
const isPrimary=(f:{is_primary?:boolean|number|null})=>f.is_primary===true||f.is_primary===1;
const visible=computed(()=>projects.value.filter(p=>isArchived(p)===(filter.value==="archived")&&(!query.value.trim()||p.name.toLowerCase().includes(query.value.trim().toLowerCase())||p.folders.some(f=>f.path.toLowerCase().includes(query.value.trim().toLowerCase())))));
const archivedCount=computed(()=>projects.value.filter(isArchived).length);
let loadingRequest = false;
let pendingLoad = false;
async function load(){
  if(loadingRequest){pendingLoad=true;return;}
  loadingRequest=true;
  try{
    do{
      pendingLoad=false;
      const id=++loadGeneration,scope=scopeGeneration,service=props.service;
      loading.value=true;error.value="";
      try{
        const [p,s]=await Promise.all([service.list(),service.discoveredRepos()]);
        if(id===loadGeneration&&scope===scopeGeneration&&service===props.service){
          projects.value=p;
          suggestions.value=s.filter(r=>!p.some(x=>x.folders.some(f=>f.path===r.root)));
        }
      }catch(e){
        if(id===loadGeneration&&scope===scopeGeneration&&service===props.service)
          error.value=e instanceof Error?e.message:"Could not load projects";
      }finally{
        if(id===loadGeneration&&scope===scopeGeneration&&service===props.service)loading.value=false;
      }
    }while(pendingLoad);
  }finally{loadingRequest=false;}
}
function create(r?:DiscoveredRepo){editor.value={id:null,name:r?.label??"",description:"",color:null,folder:r?.root??""};}
function edit(p:ProjectInfo){editor.value={id:p.id,name:p.name,description:p.description??"",color:p.color??null,folder:""};}
async function save(){const d=editor.value;if(!d||saving.value)return;if(!d.name.trim()){error.value="Project name is required";return;}const service=props.service,scope=scopeGeneration;saving.value=true;try{if(d.id)await service.update(d.id,d.name.trim(),d.description.trim(),d.color);else await service.create(d.name.trim(),d.folder.trim()||null,d.color);if(scope!==scopeGeneration||service!==props.service)return;editor.value=null;notice.value=d.id?"Project updated":"Project created";await load();}catch(e){if(scope===scopeGeneration&&service===props.service)error.value=e instanceof Error?e.message:"Could not save project";}finally{if(scope===scopeGeneration&&service===props.service)saving.value=false;}}
async function mutate(p:ProjectInfo,fn:()=>Promise<unknown>,message:string){if(busy.value)return;const service=props.service,scope=scopeGeneration;busy.value=p.id;try{await fn();if(scope!==scopeGeneration||service!==props.service)return;notice.value=message;await load();}catch(e){if(scope===scopeGeneration&&service===props.service)error.value=e instanceof Error?e.message:"Project action failed";}finally{if(scope===scopeGeneration&&service===props.service)busy.value="";}}
async function addFolder(){const p=folderProject.value,path=folderPath.value.trim();if(!p||!path)return;await mutate(p,()=>props.service.addFolder(p.id,path),"Folder added");folderProject.value=null;folderPath.value="";}
async function removeFolder(p:ProjectInfo,path:string){if(!window.confirm("Remove folder "+path+"?"))return;await mutate(p,()=>props.service.removeFolder(p.id,path),"Folder removed");}
async function primaryFolder(p:ProjectInfo,path:string){await mutate(p,()=>props.service.setPrimaryFolder(p.id,path),"Primary folder updated");}
async function archive(p:ProjectInfo){const next=!isArchived(p);await mutate(p,()=>props.service.setArchived(p.id,next),next?"Project archived":"Project restored");}
async function remove(){const p=deleteProject.value;if(!p)return;deleteProject.value=null;await mutate(p,()=>props.service.delete(p.id),"Project deleted");}
watch(()=>props.service,()=>{scopeGeneration++;loadGeneration++;projects.value=[];suggestions.value=[];editor.value=null;folderProject.value=null;deleteProject.value=null;pendingLoad=true;if(!loadingRequest)void load();});
watch(()=>props.refreshKey,(value,previous)=>{if(value!==previous)void load();});
onMounted(()=>void load());
</script>
<template>
<section class="projects-view">
<header class="heading"><div><h2>Projects</h2><p class="muted">Organize workspaces and associate repository folders.</p></div><div class="actions"><button class="control" :disabled="loading" @click="load">Refresh</button><button class="primary" @click="create()">New project</button></div></header>
<p v-if="error" class="error" role="alert">{{error}}</p><p v-if="notice" class="notice" role="status">{{notice}}</p>
<div class="filters"><input v-model="query" placeholder="Search projects and folders"><button :class="{selected:filter==='active'}" @click="filter='active'">Active</button><button :class="{selected:filter==='archived'}" @click="filter='archived'">Archived ({{archivedCount}})</button></div>
<div v-if="loading&&!projects.length" class="panel">Loading projects…</div><div v-else-if="!visible.length" class="panel empty">No matching projects.</div>
<article v-for="p in visible" :key="p.id" class="panel project">
<header><div class="project-title"><span class="dot" :style="{background:p.color||'var(--md-sys-color-primary)'}"></span><h3>{{p.name}}</h3><span v-if="isArchived(p)" class="pill">Archived</span></div><button class="control" :disabled="busy===p.id" @click="edit(p)">Edit</button></header>
<p v-if="p.description" class="muted">{{p.description}}</p><p v-if="!p.folders.length" class="muted">No folders linked.</p>
<div v-for="f in p.folders" :key="f.path" class="folder"><span><b v-if="isPrimary(f)" class="star">★ </b>{{f.path}}</span><div class="actions"><button class="control" :disabled="busy===p.id||isPrimary(f)" @click="primaryFolder(p,f.path)">{{isPrimary(f)?'Primary':'Make primary'}}</button><button class="danger" :disabled="busy===p.id" @click="removeFolder(p,f.path)">Remove</button></div></div>
<footer><button class="control" :disabled="busy===p.id" @click="folderProject=p">Add folder</button><button class="control" :disabled="busy===p.id" @click="archive(p)">{{isArchived(p)?'Restore':'Archive'}}</button><button class="danger" :disabled="busy===p.id" @click="deleteProject=p">Delete</button></footer>
</article>
<section v-if="filter==='active'&&!query.trim()&&suggestions.length" class="suggestions"><h3>Suggested projects</h3><p class="muted">Repository roots discovered from previous sessions.</p><article v-for="r in suggestions" :key="r.root" class="panel suggestion"><div><strong>{{r.label||r.root}}</strong><p class="muted">{{r.root}} · {{r.sessions??0}} sessions</p></div><button class="control" @click="create(r)">Create project</button></article></section>
<div v-if="editor" class="backdrop"><div class="panel modal"><h3>{{editor.id?'Edit project':'Create project'}}</h3><label>Name<input v-model="editor.name" placeholder="Project name"></label><label>Description<textarea v-model="editor.description" rows="3"></textarea></label><label v-if="!editor.id">First folder (optional)<input v-model="editor.folder" placeholder="/path/to/repository"></label><div><strong>Color</strong><div class="swatches"><button v-for="color in swatches" :key="color" :style="{background:color}" :class="{chosen:editor.color===color}" :aria-label="color" @click="editor.color=color"></button><button class="clear-color" @click="editor.color=null">Default</button></div></div><div class="modal-actions"><button class="control" @click="editor=null">Cancel</button><button class="primary" :disabled="saving" @click="save">{{saving?'Saving…':'Save'}}</button></div></div></div>
<div v-if="folderProject" class="backdrop"><div class="panel modal"><h3>Add folder to {{folderProject.name}}</h3><label>Folder path<input v-model="folderPath" placeholder="/path/to/repository"></label><div class="modal-actions"><button class="control" @click="folderProject=null;folderPath=''">Cancel</button><button class="primary" :disabled="!folderPath.trim()||!!busy" @click="addFolder">Add folder</button></div></div></div>
<div v-if="deleteProject" class="backdrop"><div class="panel modal"><h3>Delete {{deleteProject.name}}?</h3><p>Sessions and files are kept; only the project and folder links are removed.</p><div class="modal-actions"><button class="control" @click="deleteProject=null">Cancel</button><button class="danger" @click="remove">Delete</button></div></div></div>
</section>
</template>
<style scoped>
.projects-view{display:grid;gap:14px;max-width:1000px;margin:auto}.heading,.actions,.project header,.project footer,.folder,.suggestion,.modal-actions{display:flex;align-items:center;justify-content:space-between;gap:10px}.heading h2{margin:4px 0}.actions{flex-wrap:wrap}.filters{display:flex;gap:8px;flex-wrap:wrap}.filters input,.modal input,.modal textarea{flex:1;min-width:160px;padding:10px;border:1px solid var(--md-sys-color-outline);border-radius:10px;background:var(--md-sys-color-surface-container);color:var(--md-sys-color-on-surface)}.filters button,.control,.primary,.danger{padding:8px 12px;border:1px solid var(--md-sys-color-outline);border-radius:999px;background:var(--md-sys-color-surface-container);color:var(--md-sys-color-on-surface);cursor:pointer}.filters button.selected,.primary{background:var(--md-sys-color-primary);color:var(--md-sys-color-on-primary);border-color:transparent}.project{display:grid;gap:12px;padding:14px}.project-title{display:flex;align-items:center;gap:8px}.project h3{margin:0}.dot{width:12px;height:12px;border-radius:50%}.pill{font-size:12px;padding:4px 8px;border-radius:999px;background:var(--md-sys-color-surface-container-high)}.folder{padding:8px 0;border-top:1px solid var(--md-sys-color-outline-variant);overflow-wrap:anywhere}.star{color:var(--md-sys-color-primary)}.project footer{justify-content:flex-end;border-top:1px solid var(--md-sys-color-outline-variant);padding-top:10px}.danger,.error{color:var(--md-sys-color-error)}.notice{color:var(--md-sys-color-primary)}.muted{color:var(--md-sys-color-on-surface-variant)}.suggestions{display:grid;gap:8px}.suggestions h3{margin-bottom:0}.suggestion p{margin:4px 0}.backdrop{position:fixed;inset:0;z-index:1000;background:#0008;display:grid;place-items:center;padding:16px}.modal{width:min(520px,100%);max-height:85vh;overflow:auto;display:grid;gap:12px;padding:20px}.modal label{display:grid;gap:6px}.swatches{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.swatches button{width:26px;height:26px;border-radius:50%;border:2px solid transparent;cursor:pointer}.swatches button.chosen{outline:2px solid var(--md-sys-color-primary);outline-offset:2px}.swatches .clear-color{width:auto;height:auto;border-radius:999px;padding:4px 8px;background:var(--md-sys-color-surface-container);color:var(--md-sys-color-on-surface)}.modal-actions{justify-content:flex-end}.empty{text-align:center;padding:30px}@media(max-width:600px){.heading,.project header,.project footer,.folder,.suggestion{align-items:flex-start;flex-direction:column}.folder .actions{align-self:flex-end}}
</style>