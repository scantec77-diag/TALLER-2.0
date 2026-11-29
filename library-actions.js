// Acciones compartidas de biblioteca para Taller 2.0.
// El servidor Apps Script vuelve a validar el rol activo en cada operación.
const libraryActionsStyle=document.createElement('style');
libraryActionsStyle.textContent=`
.library-actions{display:flex;gap:8px;flex-wrap:wrap;margin:10px 0}
.library-row{display:flex;gap:7px;align-items:stretch;margin:5px 0}
.library-row>.card{flex:1;min-width:0;margin:0}
.library-row>button{flex:0 0 auto;margin:0;padding:8px 10px}
.library-item{padding:9px 0;border-bottom:1px solid #304258;overflow-wrap:anywhere}
.library-path{display:block;color:#b7c6d7;font-size:.82rem;margin-top:3px}
.library-dialog{width:min(520px,calc(100vw - 28px));max-height:85vh;overflow:auto;background:#142337;color:#edf3fa;border:1px solid #6b8eae;border-radius:14px;padding:16px}
.library-dialog::backdrop{background:#0009}
.library-dialog select{width:100%;padding:11px;background:#122237;color:white;border:1px solid #56738e;border-radius:8px}
`;
document.head.append(libraryActionsStyle);

function app(){return window.__tallerLibraryBindings||null}
function libraryHasUser(){return !!app()?.activeUser}
function libraryIsAdmin(){return !!app()?.isAdmin}
function libraryDate(value){if(!value)return 'Fecha no registrada';const d=new Date(value);return Number.isNaN(d.getTime())?'Fecha no registrada':d.toLocaleString('es-AR')}

function openSharedTrash(){
 if(!libraryHasUser()||!app()?.libraryServer)return;
 app().view.innerHTML='<button class="back" id="libraryTrashBack" type="button">← Volver</button><h2>🗑 Papelera compartida</h2><p>Los elementos eliminados desde Taller se conservan en la papelera de Google Drive.</p><p id="libraryTrashStatus" role="status">Cargando papelera…</p><div id="libraryTrashList"></div>';
 document.getElementById('libraryTrashBack').onclick=()=>app().getHome()();
 const status=document.getElementById('libraryTrashStatus'),list=document.getElementById('libraryTrashList');
 (async()=>{
   try{
    let pageToken='',items=[];
    do{const result=await app().libraryServer.request('listarPapelera',[pageToken]);items.push(...(result.files||[]));pageToken=result.nextPageToken||''}
    while(pageToken&&items.length<10000);
    list.replaceChildren();
    if(!items.length){status.textContent='La papelera de la biblioteca está vacía.';return}
    status.textContent=items.length+' elemento(s) en la papelera.';
    for(const item of items){
      const row=document.createElement('section');row.className='library-item';
      const title=document.createElement('strong');title.textContent=(item.mimeType==='application/vnd.google-apps.folder'?'📁 ':'📄 ')+item.name;row.append(title);
      const detail=document.createElement('span');detail.className='library-path';
      detail.textContent=(item.parentPath?'Ubicación: '+item.parentPath+' · ':'')+'Eliminado: '+libraryDate(item.deletedAt)+(item.deletedBy?' · Usuario: '+item.deletedBy:' · Autor no registrado');
      row.append(detail);
      const actions=document.createElement('div');actions.className='library-actions';
      const restore=document.createElement('button');restore.type='button';restore.className='settings';restore.textContent='Restaurar';
      restore.onclick=async()=>{restore.disabled=true;status.textContent='Restaurando «'+item.name+'»…';try{await app().libraryServer.request('restaurarElemento',[item.id]);row.remove();status.textContent='Elemento restaurado.'}catch(e){restore.disabled=false;status.textContent='No se pudo restaurar: '+(e.message||e)}};
      actions.append(restore);
      if(libraryIsAdmin()){
       const purge=document.createElement('button');purge.type='button';purge.className='settings';purge.textContent='Eliminar definitivamente';
       purge.onclick=async()=>{if(!window.confirm('¿Eliminar definitivamente «'+item.name+'»? Esta acción no se puede deshacer.'))return;purge.disabled=true;status.textContent='Eliminando definitivamente…';try{await app().libraryServer.request('eliminarDefinitivamente',[item.id]);row.remove();status.textContent='Elemento eliminado definitivamente.'}catch(e){purge.disabled=false;status.textContent='No se pudo eliminar: '+(e.message||e)}};
       actions.append(purge);
      }
      row.append(actions);list.append(row);
    }
   }catch(e){status.textContent='No se pudo cargar la papelera: '+(e.message||e)}
 })();
}

function openMoveDialog(file){
 if(!libraryHasUser())return;
 const dialog=document.createElement('dialog');dialog.className='library-dialog';
 dialog.innerHTML='<h2>Mover archivo</h2><p></p><label>Carpeta de destino<select aria-label="Carpeta de destino"><option value="">Cargando carpetas…</option></select></label><p role="status"></p><div class="library-actions"><button type="button" class="settings" data-cancel>Cancelar</button><button type="button" class="settings" data-move disabled>Mover</button></div>';
 dialog.querySelector('p').textContent='Elegí el destino para «'+file.name+'».';
 document.body.append(dialog);
 const select=dialog.querySelector('select'),status=dialog.querySelector('[role=status]'),move=dialog.querySelector('[data-move]');
 dialog.querySelector('[data-cancel]').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 dialog.showModal();
 (async()=>{try{
   const data=await app().libraryServer.request('listarCarpetasDestino',[]);
   const folders=(data.folders||[]).filter(folder=>folder.id!==app().driveTrail[app().driveTrail.length-1]?.id);
   select.replaceChildren();
   for(const folder of folders){const option=document.createElement('option');option.value=folder.id;option.textContent=folder.path;select.append(option)}
   if(!folders.length){select.innerHTML='<option value="">No hay carpetas destino disponibles</option>';status.textContent='No se encontraron carpetas.';return}
   move.disabled=false;
 }catch(e){select.innerHTML='<option value="">No se pudieron cargar las carpetas</option>';status.textContent='Error: '+(e.message||e)} })();
 move.onclick=async()=>{const destination=select.value;if(!destination)return;move.disabled=true;status.textContent='Moviendo archivo…';try{await app().libraryServer.request('moverArchivo',[file.id,destination]);status.textContent='Archivo movido.';setTimeout(()=>{if(dialog.open)dialog.close();app().browseDriveFolder()},450)}catch(e){status.textContent='No se pudo mover: '+(e.message||e);move.disabled=false}};
}

function decorateDriveFiles(){
 if(!libraryHasUser()||typeof app().driveListing==='undefined'||!app().driveListing)return;
 const list=document.getElementById('driveItems');if(!list)return;
 const term=String(document.getElementById('driveSearch')?.value||'').trim().toLocaleLowerCase('es');
 const found=term?app().driveListing.files.filter(f=>f.name.toLocaleLowerCase('es').includes(term)):app().driveListing.files;
 const visible=found.slice(app().driveListing.page*80,app().driveListing.page*80+80);
 const cards=[...list.querySelectorAll(':scope > button.card')];
 cards.forEach((card,index)=>{
  const file=visible[index];if(!file||card.parentElement?.classList.contains('library-row'))return;
  const row=document.createElement('div');row.className='library-row';
  const folder=file.mimeType==='application/vnd.google-apps.folder';
  if(!folder){
   const move=document.createElement('button');move.type='button';move.className='settings';move.textContent='Mover';move.setAttribute('aria-label','Mover '+file.name);
   move.onclick=()=>openMoveDialog(file);row.append(move);
  }
  const remove=document.createElement('button');remove.type='button';remove.className='settings';remove.textContent=folder?'Eliminar carpeta':'Enviar a papelera';
  remove.setAttribute('aria-label',remove.textContent+' '+file.name);
  if(folder&&(!libraryIsAdmin()||app().driveTrail[app().driveTrail.length-1]?.id!==app().config.root))return;
  remove.onclick=async()=>{if(!window.confirm(folder?'¿Mover la carpeta «'+file.name+'» y su contenido a la papelera de Drive?':'¿Enviar «'+file.name+'» a la papelera compartida?'))return;remove.disabled=true;try{await app().libraryServer.request(folder?'eliminarCarpeta':'eliminarArchivo',folder?[file.id]:[file.id]);app().browseDriveFolder()}catch(e){remove.disabled=false;alert('No se pudo enviar a la papelera: '+(e.message||e))}};
  card.replaceWith(row);row.prepend(card);row.append(remove);
 });
}
function manageFoldersForAuthorizedUsers(){
 if(!libraryHasUser()||!app()?.libraryServer)return app().getHome()();
 app().view.innerHTML='<button type="button" class="back" id="libraryFoldersBack">← Volver</button><h2>📁 Gestión de carpetas</h2><p>Las cuentas activas pueden crear y renombrar carpetas. Solo el Administrador puede eliminar carpetas; al eliminarlas se envían a la papelera de Drive.</p><label>Nueva carpeta<input id="libraryNewFolderName" maxlength="120" placeholder="Nombre de la carpeta"></label><button type="button" class="settings" id="libraryCreateFolder">Crear carpeta</button><p id="libraryFolderStatus" role="status"></p><h3>Carpetas de la biblioteca</h3><div id="libraryFolderList"></div>';
 document.getElementById('libraryFoldersBack').onclick=()=>app().getHome()();
 const status=document.getElementById('libraryFolderStatus'),list=document.getElementById('libraryFolderList');
 async function load(){
  list.textContent='Cargando carpetas…';
  try{
   let pageToken='',folders=[];
   do{const page=await app().libraryServer.request('listarCarpetasAdministrables',[app().config.root,pageToken]);folders.push(...(page.files||[]));pageToken=page.nextPageToken||''}while(pageToken);
   list.replaceChildren();
   if(!folders.length){list.textContent='No hay carpetas principales.';return}
   for(const folder of folders){
    const row=document.createElement('section');row.className='library-item';
    const name=document.createElement('strong');name.textContent=folder.name;row.append(name);
    const input=document.createElement('input');input.value=folder.name;input.maxLength=120;input.setAttribute('aria-label','Nuevo nombre para '+folder.name);
    const actions=document.createElement('div');actions.className='library-actions';
    const rename=document.createElement('button');rename.type='button';rename.className='settings';rename.textContent='Renombrar';
    rename.onclick=async()=>{rename.disabled=true;try{const result=await app().libraryServer.request('renombrarCarpeta',[folder.id,input.value.trim()]);status.textContent='Carpeta renombrada a «'+result.name+'».';await load()}catch(e){rename.disabled=false;status.textContent='No se pudo renombrar: '+(e.message||e)}};
    actions.append(rename);
    if(libraryIsAdmin()){
     const remove=document.createElement('button');remove.type='button';remove.className='settings';remove.textContent='Eliminar carpeta';
     remove.onclick=async()=>{if(!window.confirm('¿Enviar la carpeta «'+folder.name+'» y su contenido a la papelera?'))return;remove.disabled=true;try{await app().libraryServer.request('eliminarCarpeta',[folder.id]);status.textContent='Carpeta enviada a la papelera.';await load()}catch(e){remove.disabled=false;status.textContent='No se pudo eliminar: '+(e.message||e)}};
     actions.append(remove);
    }
    row.append(input,actions);list.append(row);
   }
  }catch(e){list.textContent='No se pudieron cargar las carpetas: '+(e.message||e)}
 }
 document.getElementById('libraryCreateFolder').onclick=async()=>{const name=document.getElementById('libraryNewFolderName');if(!name.value.trim()){status.textContent='Escribí un nombre.';return}const button=document.getElementById('libraryCreateFolder');button.disabled=true;try{const result=await app().libraryServer.request('crearCarpeta',[app().config.root,name.value.trim()]);name.value='';status.textContent='Carpeta creada: '+result.name;button.disabled=false;await load()}catch(e){button.disabled=false;status.textContent='No se pudo crear: '+(e.message||e)}};
 load();
}
let libraryActionsInstalled=false;
function installLibraryActions(){
 if(libraryActionsInstalled)return;
 if(!app()){
  if(document.readyState==='complete')setTimeout(installLibraryActions,0);
  else window.addEventListener('load',installLibraryActions,{once:true});
  return;
 }
 libraryActionsInstalled=true;
 const originalPaintDriveFiles=app().getPaintDriveFiles();
 app().setPaintDriveFiles(function(){originalPaintDriveFiles();decorateDriveFiles()});
 document.getElementById('driveSearch')?.addEventListener('input',decorateDriveFiles);
 const originalHome=app().getHome();
 const wrappedHome=function(...args){originalHome(...args);setTimeout(addHomeActions,0)};
 app().setHome(wrappedHome);
 window.home=wrappedHome;
 app().setManageFolders(manageFoldersForAuthorizedUsers);window.manageFolders=manageFoldersForAuthorizedUsers;
 const status=document.getElementById('folderSyncStatus');
 function addHomeActions(){
  if(!libraryHasUser())return;
  const sync=document.getElementById('folderSyncStatus');if(!sync||document.getElementById('libraryHomeActions'))return;
  const box=document.createElement('div');box.id='libraryHomeActions';box.className='library-actions';
  if(!libraryIsAdmin()){
   const folders=document.createElement('button');folders.type='button';folders.className='settings';folders.textContent='📁 Carpetas';folders.onclick=manageFoldersForAuthorizedUsers;box.append(folders);
  }
  const trash=document.createElement('button');trash.type='button';trash.className='settings';trash.textContent='🗑 Papelera';trash.onclick=openSharedTrash;
  sync.before(box);box.append(trash);
 }
 setInterval(addHomeActions,1000);addHomeActions();
}
installLibraryActions();
