(() => {
"use strict";
const $=id=>document.getElementById(id);
const ui={status:$("statusText"),dot:$("statusDot"),import:$("importButton"),welcomeImport:$("welcomeImport"),welcome:$("welcome"),messages:$("messages"),model:$("modelName"),stop:$("stopButton"),form:$("composer"),prompt:$("prompt"),send:$("sendButton"),toast:$("toast"),conversation:$("conversation")};
const bridge=()=>window.HamrahAndroid||null;
let ready=false,busy=false,history=[],toastTimer=null;
function toast(message){ui.toast.textContent=message||"Something went wrong.";ui.toast.hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>ui.toast.hidden=true,4200)}
function status(text,state){ui.status.textContent=text;ui.dot.parentElement.dataset.state=state||"idle"}
function setReady(model){ready=true;ui.model.textContent=model||"Model loaded";ui.prompt.disabled=false;ui.prompt.placeholder="Message your model…";ui.send.disabled=false;ui.stop.disabled=false;ui.welcome.hidden=true;status("Model ready","ready")}
function setStopped(){ready=false;ui.prompt.disabled=true;ui.prompt.placeholder="Load a model to start chatting…";ui.send.disabled=true;ui.stop.disabled=true;status("Engine stopped","idle")}
function addMessage(role,text){const row=document.createElement("div");row.className="message "+role;const body=document.createElement("div");body.className="message-body";const label=document.createElement("span");label.className="message-label";label.textContent=role==="user"?"YOU":"HAMRAH AI";const content=document.createElement("div");content.className="message-content";content.textContent=text;body.append(label,content);row.append(body);ui.messages.append(row);ui.conversation.scrollTop=ui.conversation.scrollHeight;return content}
function importModel(){const b=bridge();if(!b){toast("Android model picker is unavailable.");return}try{b.pickModel()}catch(e){toast(e.message)}}
function refresh(){const b=bridge();if(!b)return;try{const state=JSON.parse(b.getEngineStatus());if(state.serverActive)setReady(state.model);else{setStopped();if(state.model)ui.model.textContent=state.model}const models=JSON.parse(b.getModelCatalog());if(!state.model&&models.length)ui.model.textContent=models.length+" GGUF model(s) available"}catch(e){toast("Could not read engine status: "+e.message)}}
function submit(event){event.preventDefault();const text=ui.prompt.value.trim();if(!text||!ready||busy)return;history.push({role:"user",content:text});addMessage("user",text);ui.prompt.value="";ui.prompt.style.height="auto";const target=addMessage("assistant","");target.parentElement.classList.add("generating");busy=true;ui.send.disabled=true;window.__assistantTarget=target;const b=bridge();try{const result=b.sendMessage(JSON.stringify(history));if(result!=="Message queued.")throw new Error(result||"Could not queue message")}catch(e){window.__assistantTarget=null;busy=false;ui.send.disabled=false;toast(e.message);history.pop();target.textContent="";return}}
function onToken(token){if(!window.__assistantTarget)return;window.__assistantTarget.textContent+=token;ui.conversation.scrollTop=ui.conversation.scrollHeight}
function onChatComplete(){const target=window.__assistantTarget;if(target){history.push({role:"assistant",content:target.textContent});target.parentElement.classList.remove("generating")}window.__assistantTarget=null;busy=false;ui.send.disabled=!ready}
function onChatError(message){const target=window.__assistantTarget;if(target){target.textContent=target.textContent||("Error: "+message);target.parentElement.classList.remove("generating")}window.__assistantTarget=null;busy=false;ui.send.disabled=!ready;toast(message)}
function onServerStarting(name){ready=false;status("Loading model…","loading");ui.model.textContent=name||"Loading GGUF";ui.prompt.disabled=true;ui.send.disabled=true;ui.stop.disabled=true;ui.welcome.hidden=false}
function onServerReady(name){setReady(name);toast("Model loaded and llama.cpp is ready.")}
function onServerError(message){setStopped();status("Engine error","error");toast(message)}
function onServerStopped(){setStopped();toast("Engine stopped.")}
function onModelLoading(message){status(message||"Importing model…","loading");ui.welcome.hidden=false}
function onModelCopyProgress(percent){status("Importing "+percent+"%","loading")}
function onModelError(message){onServerError(message)}
window.HamrahApp={refresh,onServerStarting,onServerReady,onServerError,onServerStopped,onModelLoading,onModelCopyProgress,onModelError,onChatToken:onToken,onChatComplete,onChatError,showError:toast};
ui.import.addEventListener("click",importModel);ui.welcomeImport.addEventListener("click",importModel);ui.form.addEventListener("submit",submit);
ui.prompt.addEventListener("input",()=>{ui.prompt.style.height="auto";ui.prompt.style.height=Math.min(ui.prompt.scrollHeight,160)+"px"});
ui.prompt.addEventListener("keydown",event=>{if(event.key==="Enter"&&!event.shiftKey){event.preventDefault();ui.form.requestSubmit()}});
ui.stop.addEventListener("click",()=>{const b=bridge();if(b){try{b.stopServer()}catch(e){toast(e.message)}}});
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh()});
window.addEventListener("load",()=>{if(bridge())refresh()});
setStopped();refresh();
})();