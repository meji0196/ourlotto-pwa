/* PWA V1.0 layer: deliberately separate from lottery logic and V003 QR payloads. */
(function(){
'use strict';
const VERSION='PWA V1.0 (V14-DC)';
const BACKUP_FORMAT='aoer-lottery-localstorage-backup';
const isAppKey=key=>/^(?:aoer(?:[._-]|$)|OurLotto_|lotto(?:[._-]|D100|Smart))/i.test(key);
let deferredInstall=null;
let registration=null;
let updateWaiting=null;
let updateRequested=false;
let updateNotification=null;
const securePage=location.protocol==='https:'||location.hostname==='localhost'||location.hostname==='127.0.0.1';
const standalone=()=>window.matchMedia('(display-mode: standalone)').matches||window.navigator.standalone===true;
const el=(tag,cls,txt)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e};
const byId=id=>document.getElementById(id);
function pwaStatus(text){
 const status=byId('aoerPwaStatus');if(status)status.textContent=text;
}
function updateInstallHelp(){
 const help=byId('aoerPwaInstallHelp');
 const button=byId('aoerPwaInstall');
 if(!help||!button)return;
 if(standalone()){help.textContent='目前已從手機主畫面以 App 模式啟動。';button.hidden=true;return;}
 if(deferredInstall){help.textContent='目前瀏覽器支援安裝，點下方按鈕即可進行。';button.hidden=false;return;}
 button.hidden=true;
 if(/iPad|iPhone|iPod/.test(navigator.userAgent)){
   help.textContent='iPhone：在 Safari 開啟本網站，點「分享」→「加入主畫面」，並選擇以 Web App 開啟。';
 }else if(!securePage){
   help.textContent='請先將完整 PWA 資料夾部署到 HTTPS 網址；直接開啟 HTML 檔案無法安裝或啟用離線快取。';
 }else{
   help.textContent='Android／電腦：請使用 Chrome／Edge 的選單「安裝應用程式」或「加入主畫面」。';
 }
}
async function askInstall(){
 if(!deferredInstall){updateInstallHelp();return}
 const prompt=deferredInstall;deferredInstall=null;
 try{await prompt.prompt();await prompt.userChoice;}catch(e){console.warn('[Aoer PWA] install',e)}
 updateInstallHelp();
}
function downloadJson(data){
 const date=new Date();const pad=n=>String(n).padStart(2,'0');
 const filename=`奧爾樂透選號備份_${date.getFullYear()}${pad(date.getMonth()+1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}.json`;
 const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json;charset=utf-8'});
 const url=URL.createObjectURL(blob),a=document.createElement('a');
 a.href=url;a.download=filename;a.style.display='none';document.body.appendChild(a);a.click();
 setTimeout(()=>{a.remove();URL.revokeObjectURL(url)},12000);
}
function exportBackup(){
 try{
   const entries=[];
   // The app uses localStorage for notebook, favorites, preferences and history snapshots.
   for(let i=0;i<localStorage.length;i++){
     const key=localStorage.key(i);if(key!==null&&isAppKey(key))entries.push([key,localStorage.getItem(key)]);
   }
   entries.sort((a,b)=>a[0].localeCompare(b[0]));
   const snapshot={format:BACKUP_FORMAT,version:1,createdAt:new Date().toISOString(),appVersion:VERSION,origin:location.origin,entries};
   downloadJson(snapshot);pwaStatus(`已建立備份：${entries.length} 項本機資料。請將 JSON 檔案妥善保存。`);
 }catch(e){pwaStatus('備份失敗：'+String(e.message||e));}
}
function assertBackup(data){
 if(!data||typeof data!=='object'||data.format!==BACKUP_FORMAT||data.version!==1||!Array.isArray(data.entries))throw Error('不是本程式支援的備份檔');
 if(data.entries.length>1500)throw Error('備份資料筆數異常');
 const seen=new Set();
 for(const entry of data.entries){
   if(!Array.isArray(entry)||entry.length!==2||typeof entry[0]!=='string'||typeof entry[1]!=='string'||entry[0].length>400||!isAppKey(entry[0])||seen.has(entry[0]))throw Error('備份資料格式不正確或重複');
   seen.add(entry[0]);
 }
 return data.entries;
}
async function restoreBackup(file){
 if(!file)return;
 try{
   if(file.size>16*1024*1024)throw Error('備份檔超過 16 MB 上限');
   const data=JSON.parse(await file.text());const entries=assertBackup(data);
   const originWarning=data.origin!==location.origin?'\n注意：備份來源與目前網站網址不同。':'';
   if(!confirm(`準備還原 ${entries.length} 項資料。\n相同項目將被覆蓋，其他項目不會刪除。${originWarning}\n建議先匯出目前資料備份。是否繼續？`))return;
   const originals=entries.map(([key])=>[key,localStorage.getItem(key)]);
   try{for(const [key,value] of entries)localStorage.setItem(key,value)}catch(e){
     for(const [key,value] of originals){try{if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value)}catch{}}
     throw Error('儲存空間不足或沒有權限，已嘗試恢復匯入前資料：'+String(e.message||e));
   }
   pwaStatus(`已還原 ${entries.length} 項資料，重新載入以套用設定。`);
   alert('備份已匯入，App 將重新開啟。');location.reload();
 }catch(e){pwaStatus('還原失敗：'+String(e.message||e));}
}
async function requestPersistence(){
 if(!navigator.storage||!navigator.storage.persist){pwaStatus('此瀏覽器不支援要求持久化儲存，請定期匯出備份。');return}
 try{
   const granted=await navigator.storage.persist();
   pwaStatus(granted?'瀏覽器已核准持久化儲存，但仍建議定期備份。':'瀏覽器尚未核准持久化儲存，請定期備份。');
 }catch(e){pwaStatus('無法確認儲存保護狀態：'+String(e.message||e))}
}
function updateBanner(){
 if(updateNotification)return updateNotification;
 const banner=el('aside','aoer-pwa-update');banner.id='aoerPwaUpdateBanner';
 banner.setAttribute('role','status');banner.innerHTML='<strong>奧爾樂透有新版本</strong><span>更新會重新載入畫面，請先確認目前投注已儲存。</span>';
 const reload=el('button','','重新開啟更新');reload.type='button';reload.addEventListener('click',activateUpdate);
 const dismiss=el('button','aoer-pwa-update-close','稍後');dismiss.type='button';dismiss.addEventListener('click',()=>banner.remove());
 banner.append(reload,dismiss);document.body.appendChild(banner);updateNotification=banner;return banner;
}
function showUpdate(waiting){updateWaiting=waiting;pwaStatus('偵測到新版本，請先保存投注再更新。');updateBanner()}
function activateUpdate(){
 if(!updateWaiting){pwaStatus('目前沒有等待安裝的新版本。');return}
 updateRequested=true;updateWaiting.postMessage({type:'AOER_ACTIVATE_UPDATE'});
}
async function checkAppUpdate(){
 if(!registration){pwaStatus('此環境尚未啟用 PWA 更新服務。');return}
 pwaStatus('正在檢查程式更新…');
 try{await registration.update();if(registration.waiting){showUpdate(registration.waiting)}else pwaStatus('已完成更新檢查；若有新版會顯示提示。')}
 catch(e){pwaStatus('目前無法連線檢查更新；既有離線版本仍可使用。')}
}
async function registerServiceWorker(){
 if(!('serviceWorker' in navigator)||!securePage){pwaStatus('目前尚未啟用離線快取：需要 HTTPS 網站或 localhost。');return}
 try{
   registration=await navigator.serviceWorker.register('./sw.js',{scope:'./'});
   registration.addEventListener('updatefound',()=>{
     const worker=registration.installing;if(!worker)return;
     worker.addEventListener('statechange',()=>{
       if(worker.state==='installed'&&navigator.serviceWorker.controller)showUpdate(worker);
       if(worker.state==='activated'&&!updateRequested)pwaStatus('離線所需的基本檔案已準備完成。');
     });
   });
   if(registration.waiting)showUpdate(registration.waiting);
   navigator.serviceWorker.addEventListener('controllerchange',()=>{
     if(updateRequested){updateRequested=false;location.reload()}
     else pwaStatus('PWA 離線功能已啟用。');
   });
   await navigator.serviceWorker.ready;
   pwaStatus(navigator.onLine?'離線快取已就緒；有網路時可檢查新獎號。':'目前離線，可使用已快取的程式和已保存資料。');
   // Same startup-only policy as draw sync: no background polling or background tasks.
   await checkAppUpdate();
 }catch(e){pwaStatus('離線快取未能啟用：'+String(e.message||e));console.warn('[Aoer PWA] SW',e)}
}
function installSettingsUI(){
 let parent=document.querySelector('#awPrinterDialog .aw-panel');
 if(!parent)parent=document.querySelector('#awPrinterDialog');
 if(!parent)return false;
 if(byId('aoerPwaSettings'))return true;
 const section=el('section','aoer-pwa-settings');section.id='aoerPwaSettings';
 section.innerHTML=`
  <h3>安裝及資料備份</h3>
  <p id="aoerPwaInstallHelp">請使用支援的瀏覽器安裝。</p>
  <div class="aoer-pwa-actions">
   <button id="aoerPwaInstall" type="button" hidden>安裝到裝置</button>
   <button id="aoerPwaExport" type="button">匯出備份</button>
   <button id="aoerPwaImport" type="button">匯入備份</button>
   <input id="aoerPwaImportInput" type="file" accept="application/json,.json" hidden />
   <button id="aoerPwaPersist" type="button">保護本機儲存</button>
   <button id="aoerPwaCheckUpdate" type="button">檢查新版</button>
  </div>
  <p id="aoerPwaStatus" role="status" aria-live="polite">尚未檢查離線狀態。</p>
  <small>備份為 JSON 檔案，只包含奧爾樂透的本機資料，不會上傳至伺服器。清除網站資料或更換手機前，請先匯出備份。</small>`;
 parent.appendChild(section);
 byId('aoerPwaInstall').addEventListener('click',askInstall);
 byId('aoerPwaExport').addEventListener('click',exportBackup);
 byId('aoerPwaImport').addEventListener('click',()=>byId('aoerPwaImportInput').click());
 byId('aoerPwaImportInput').addEventListener('change',async e=>{await restoreBackup(e.target.files?.[0]);e.target.value=''});
 byId('aoerPwaPersist').addEventListener('click',requestPersistence);
 byId('aoerPwaCheckUpdate').addEventListener('click',checkAppUpdate);
 updateInstallHelp();return true;
}
function start(){
 if(!installSettingsUI()){
   // Existing settings dialog may be dynamically created after the page loads.
   const observer=new MutationObserver(()=>{if(installSettingsUI())observer.disconnect()});
   observer.observe(document.body,{childList:true,subtree:true});
 }
 window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;updateInstallHelp()});
 window.addEventListener('appinstalled',()=>{deferredInstall=null;updateInstallHelp()});
 window.addEventListener('online',()=>pwaStatus('網路連線已恢復。'));
 window.addEventListener('offline',()=>pwaStatus('目前離線，僅能使用已保存的獎號資料。'));
 registerServiceWorker();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
window.AoerPWA=Object.freeze({version:VERSION,exportBackup,checkUpdate:checkAppUpdate,installAvailable:()=>!!deferredInstall});
})();
