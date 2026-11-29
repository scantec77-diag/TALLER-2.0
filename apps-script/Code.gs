/**
 * Taller 2.0 — biblioteca privada. Ejecutar COMO la cuenta que tiene
 * acceso a la carpeta raíz. Publicar acceso "Cualquier persona", ya que
 * CADA operación valida un Firebase ID token y un rol en Firestore.
 * No poner contraseñas, tokens permanentes ni claves privadas aquí.
 */
const LIBRARY_ROOT_='11cVCcyrGyjp17oqkjZ5uS93PqstprZ9Y';
const FIREBASE_WEB_API_KEY_='AIzaSyCHFS8iMwgTdK_JGsxSTodblP6OJFahWbA';
const FIREBASE_PROJECT_='taller-2-0';
const MAX_CHUNK_=384*1024;

// La biblioteca se abre con POST desde Taller 2.0: no hay segundo login de Google.
function doGet(){
  return HtmlService.createHtmlOutput('<h2>Biblioteca de Taller 2.0</h2><p>Abrí un manual desde Taller 2.0 para ingresar.</p>')
    .setTitle('Taller 2.0 · Biblioteca');
}
function doPost(e){
  try{
    const params=(e&&e.parameter)||{};
    const user=validUser_(String(params.idToken||''));
    const folder=String(params.folderId||LIBRARY_ROOT_);
    const info=allowedFile_(folder,true);
    const session=Utilities.getUuid()+'-'+Utilities.getUuid();
    CacheService.getScriptCache().put('library_'+session,JSON.stringify({uid:user.uid,token:String(params.idToken||'')}),21600);
    const t=HtmlService.createTemplateFromFile('Biblioteca');
    t.sessionJson=JSON.stringify(session);
    t.bridgeJson=JSON.stringify(params.mode==='bridge');
    t.bridgeNonceJson=JSON.stringify(/^[0-9a-f-]{36}$/.test(String(params.bridgeNonce||''))?params.bridgeNonce:'');
    t.folderJson=JSON.stringify(folder);
    t.folderNameJson=JSON.stringify(info.name||'Biblioteca').replace(/</g,'\\u003c');
    const output=t.evaluate().setTitle('Taller 2.0 · Biblioteca');
    return params.mode==='bridge'||params.mode==='embedded'?output.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL):output;
  }catch(err){
    if(e?.parameter?.mode==='bridge'&&/^[0-9a-f-]{36}$/.test(String(e.parameter.bridgeNonce||''))){
      const message={channel:'taller-library-v1',nonce:e.parameter.bridgeNonce,type:'ready',error:'Tu cuenta de Taller no tiene acceso a la biblioteca o la sesión venció. Volvé a ingresar con tu cuenta personal.'};
      return HtmlService.createHtmlOutput('<script>window.top.postMessage('+JSON.stringify(message).replace(/</g,'\\u003c')+',"https://scantec77-diag.github.io")</script>').setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
    }
    const denied=HtmlService.createHtmlOutput('<h3>Acceso a la biblioteca no autorizado</h3>'+
      '<p>Volvé a Taller 2.0 para iniciar sesión o pedir permiso de acceso.</p>'+
      '<p><a target="_top" href="https://scantec77-diag.github.io/TALLER-2.0/">Volver a Taller 2.0</a></p>')
      .setTitle('Taller 2.0 · Permiso requerido');
    return e?.parameter?.mode==='embedded'?denied.setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL):denied;
  }
}
function validSession_(session){
  if(!/^[0-9a-f-]{73}$/.test(String(session||'')))throw Error('Sesión inválida. Volvé a ingresar desde Taller 2.0.');
  const stored=CacheService.getScriptCache().get('library_'+session);
  if(!stored)throw Error('La sesión de biblioteca venció. Volvé a ingresar desde Taller 2.0.');
  let identity;try{identity=JSON.parse(stored)}catch(_){}
  if(!identity?.uid||!identity?.token)throw Error('Sesión inválida. Reconectá la biblioteca.');
  // Recheck revocation on every operation; a cached session is not permission.
  checkLibraryRole_(identity.uid,identity.token);
  return identity.uid;
}
function requireAdminSession_(session){
  validSession_(session);
  const stored=CacheService.getScriptCache().get('library_'+session);
  let identity;try{identity=JSON.parse(stored||'{}')}catch(_){identity={}}
  if(!identity.uid||!identity.token)throw Error('La sesión de biblioteca venció. Volvé a ingresar.');
  const roleUrl='https://firestore.googleapis.com/v1/projects/'+FIREBASE_PROJECT_+
    '/databases/(default)/documents/roles/'+encodeURIComponent(identity.uid);
  const role=jsonRequest_(roleUrl,{headers:{Authorization:'Bearer '+identity.token}});
  if(role.fields?.role?.stringValue!=='admin'||(role.fields?.status?.stringValue||'active')!=='active')
    throw Error('Solo un administrador activo puede gestionar carpetas.');
  return identity;
}
function jsonRequest_(url,opt){
  const response=UrlFetchApp.fetch(url,Object.assign({muteHttpExceptions:true,followRedirects:true},opt||{}));
  const code=response.getResponseCode();
  let data={};
  try{data=JSON.parse(response.getContentText())}catch(_){}
  if(code<200||code>=300)throw Error('El servicio rechazó la solicitud ('+code+').');
  return data;
}
function validUser_(token){
  if(typeof token!=='string'||token.length<100||token.length>9000)throw Error('Ingresá a Taller 2.0 con tu cuenta Google.');
  const key=Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,token)
    .map(x=>(x<0?x+256:x).toString(16).padStart(2,'0')).join('');
  const cache=CacheService.getScriptCache();
  const previous=cache.get('auth_'+key);
  if(previous){checkLibraryRole_(previous,token);return {uid:previous}};
  const verify=jsonRequest_('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(FIREBASE_WEB_API_KEY_),{
    method:'post',contentType:'application/json',payload:JSON.stringify({idToken:token})
  });
  const user=verify.users&&verify.users[0];
  if(!user||!user.localId||!user.emailVerified)throw Error('Cuenta no verificada.');
  const providers=user.providerUserInfo||[];
  if(!providers.some(p=>p.providerId==='google.com'))throw Error('Ingresá con Google.');
  checkLibraryRole_(user.localId,token);
  cache.put('auth_'+key,user.localId,120);
  return {uid:user.localId};
}
function checkLibraryRole_(uid,token){
  const roleUrl='https://firestore.googleapis.com/v1/projects/'+FIREBASE_PROJECT_+
    '/databases/(default)/documents/roles/'+encodeURIComponent(uid);
  let roles;
  try{roles=jsonRequest_(roleUrl,{headers:{Authorization:'Bearer '+token}})}
  catch(error){
    if(/\(401\)/.test(error.message))throw Error('La sesión de biblioteca venció. Reconectá para continuar.');
    throw error;
  }
  const role=roles.fields?.role?.stringValue||'';
  const status=roles.fields?.status?.stringValue||'active';
  if(status==='blocked')throw Error('Tu acceso a Taller está bloqueado. Consultá al administrador.');
  if(status==='deleted')throw Error('Tu acceso a Taller fue eliminado. Consultá al administrador.');
  if(role!=='admin'&&role!=='reader'&&role!=='editor')throw Error('Tu usuario todavía no tiene permiso de biblioteca.');
}
function driveApi_(relative,opt){
  const url='https://www.googleapis.com/drive/v3/'+relative;
  const options=Object.assign({method:'get',muteHttpExceptions:true},opt||{});
  options.headers=Object.assign({Authorization:'Bearer '+ScriptApp.getOAuthToken()},options.headers||{});
  return UrlFetchApp.fetch(url,options);
}
function meta_(id){
  if(typeof id!=='string'||!/^[A-Za-z0-9_-]{8,120}$/.test(id))throw Error('Identificador inválido.');
  const res=driveApi_('files/'+encodeURIComponent(id)+'?fields=id,name,mimeType,size,modifiedTime,parents,trashed,webViewLink&supportsAllDrives=true');
  if(res.getResponseCode()!==200)throw Error('Archivo o carpeta no disponible.');
  const m=JSON.parse(res.getContentText());
  if(m.trashed)throw Error('El archivo está en la papelera.');
  return m;
}
function allowedFile_(id,folderOnly){
  let item=meta_(id);
  if(folderOnly&&item.mimeType!=='application/vnd.google-apps.folder')throw Error('No es una carpeta.');
  const original=item;
  const visited={};
  for(let i=0;i<40;i++){
    if(item.id===LIBRARY_ROOT_)return original;
    const parents=item.parents||[];
    if(!parents.length||visited[item.id])break;
    visited[item.id]=true;
    item=meta_(parents[0]);
  }
  throw Error('El archivo no pertenece a la biblioteca autorizada.');
}
function manageableRootFolder_(id){
  const folder=meta_(String(id||''));
  if(folder.id===LIBRARY_ROOT_)throw Error('La carpeta principal de la biblioteca no se puede modificar desde aquí.');
  if(folder.mimeType!=='application/vnd.google-apps.folder')throw Error('El elemento seleccionado no es una carpeta.');
  if(!(folder.parents||[]).includes(LIBRARY_ROOT_))
    throw Error('Solo se pueden gestionar carpetas ubicadas directamente en la biblioteca principal.');
  return folder;
}
function normalizedFolderName_(name){
  const value=String(name||'').trim();
  if(value.length<1||value.length>120||/[\\/\u0000-\u001f]/.test(value))
    throw Error('Usá un nombre de 1 a 120 caracteres, sin barras ni controles.');
  return value;
}
function rootFolderDuplicate_(name,exceptId){
  const target=name.trim().toLocaleLowerCase('es');
  let pageToken='',previousToken='';
  do{
    const q="'"+LIBRARY_ROOT_+"' in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder'";
    const params={
      q:q,fields:'nextPageToken,files(id,name)',pageSize:1000,
      supportsAllDrives:true,includeItemsFromAllDrives:true
    };
    if(pageToken)params.pageToken=pageToken;
    const query=Object.keys(params).map(key=>encodeURIComponent(key)+'='+encodeURIComponent(params[key])).join('&');
    const response=driveApi_('files?'+query);
    if(response.getResponseCode()!==200)throwDriveError_(response,'revisar las carpetas existentes');
    const data=JSON.parse(response.getContentText()),folders=data.files||[];
    if(folders.some(folder=>folder.id!==exceptId&&String(folder.name||'').trim().toLocaleLowerCase('es')===target))return true;
    previousToken=pageToken;pageToken=data.nextPageToken||'';
    if(pageToken&&pageToken===previousToken)throw Error('Google Drive devolvió una página repetida. Volvé a intentar.');
  }while(pageToken);
  return false;
}
function throwDriveError_(response,operation){
  const status=response.getResponseCode();
  let data={};try{data=JSON.parse(response.getContentText())}catch(_){}
  const detail=String(data.error?.message||'')+' '+response.getContentText();
  if(status===403&&/ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(detail))
    throw Error('Falta autorizar al Apps Script el permiso de escritura de Google Drive. La operación no se realizó.');
  if(status===403)throw Error('Google Drive denegó el permiso para '+operation+'. Revisá la cuenta ejecutora y el acceso a esta carpeta.');
  throw Error('Google Drive no pudo '+operation+' ('+status+').');
}
// Ejecutar una sola vez desde el editor, bajo la cuenta que publica el web app.
// Apps Script mostrará el consentimiento de Drive; la carpeta de prueba se manda a papelera.
function autorizarEscrituraDrive(){
  let temporary=null;
  try{
    const root=DriveApp.getFolderById(LIBRARY_ROOT_);
    temporary=root.createFolder('PRUEBA TEMPORAL AUTORIZACION TALLER');
    const id=temporary.getId(),name=temporary.getName();
    temporary.setTrashed(true);
    console.log('Autorización de Drive y escritura verificadas; carpeta temporal enviada a papelera: '+id);
    return {ok:true,name:name,trashed:true};
  }catch(error){
    if(temporary){
      try{temporary.setTrashed(true)}catch(cleanupError){
        console.error('No se pudo mandar a papelera la carpeta temporal '+temporary.getId()+': '+cleanupError.message);
      }
    }
    throw Error('No se pudo completar la prueba de autorización de Drive: '+(error?.message||error));
  }
}
function listarCarpetasAdministrables(session,parentId,pageToken){
  validSession_(session);
  if(String(parentId||LIBRARY_ROOT_)!==LIBRARY_ROOT_)throw Error('La administración está limitada a la carpeta principal de la biblioteca.');
  allowedFile_(LIBRARY_ROOT_,true);
  const q="'"+LIBRARY_ROOT_+"' in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder'";
  const params={q:q,fields:'nextPageToken,files(id,name)',pageSize:1000,
    orderBy:'name',supportsAllDrives:true,includeItemsFromAllDrives:true};
  if(pageToken)params.pageToken=String(pageToken);
  const query=Object.keys(params).map(key=>encodeURIComponent(key)+'='+encodeURIComponent(params[key])).join('&');
  const response=driveApi_('files?'+query);
  if(response.getResponseCode()!==200)throwDriveError_(response,'listar las carpetas');
  const data=JSON.parse(response.getContentText());
  return {files:(data.files||[]).map(folder=>({id:folder.id,name:folder.name})),nextPageToken:data.nextPageToken||''};
}
function listarCarpeta(session,folderId,pageToken){
  validSession_(session);
  allowedFile_(folderId,true);
  const q="'"+folderId+"' in parents and trashed = false";
  let params='files?'+[
    'q='+encodeURIComponent(q),
    'fields='+encodeURIComponent('nextPageToken,files(id,name,mimeType,size,webViewLink)'),
    'pageSize=1000',
    'orderBy='+encodeURIComponent('folder,name'),
    'supportsAllDrives=true','includeItemsFromAllDrives=true'
  ].join('&');
  if(pageToken)params+='&pageToken='+encodeURIComponent(String(pageToken));
  const res=driveApi_(params);
  if(res.getResponseCode()!==200)throw Error('No se pudo leer esta carpeta ('+res.getResponseCode()+').');
  const d=JSON.parse(res.getContentText());
  return {files:(d.files||[]).map(f=>({id:f.id,name:f.name,mimeType:f.mimeType,size:Number(f.size)||0,webViewLink:f.webViewLink||''})),
          nextPageToken:d.nextPageToken||''};
}
function crearCarpeta(session,parentId,name){
  validSession_(session);
  const parent=String(parentId||LIBRARY_ROOT_);
  if(parent!==LIBRARY_ROOT_)throw Error('Solo se pueden crear carpetas dentro de la biblioteca principal.');
  const folderName=normalizedFolderName_(name);
  allowedFile_(LIBRARY_ROOT_,true);
  if(rootFolderDuplicate_(folderName,''))throw Error('Ya existe una carpeta con ese nombre en la lista principal.');
  const created=driveApi_('files?fields='+encodeURIComponent('id,name,mimeType,parents')+'&supportsAllDrives=true',{
    method:'post',contentType:'application/json',
    payload:JSON.stringify({name:folderName,mimeType:'application/vnd.google-apps.folder',parents:[parent]})
  });
  if(created.getResponseCode()<200||created.getResponseCode()>=300)throwDriveError_(created,'crear la carpeta');
  return JSON.parse(created.getContentText());
}
function renombrarCarpeta(session,folderId,name){
  validSession_(session);
  const folder=manageableRootFolder_(folderId),folderName=normalizedFolderName_(name);
  if(rootFolderDuplicate_(folderName,folder.id))throw Error('Ya existe otra carpeta con ese nombre en la lista principal.');
  const response=driveApi_('files/'+encodeURIComponent(folder.id)+'?supportsAllDrives=true&fields='+encodeURIComponent('id,name,mimeType,parents'),{
    method:'patch',contentType:'application/json',payload:JSON.stringify({name:folderName})
  });
  if(response.getResponseCode()<200||response.getResponseCode()>=300)throwDriveError_(response,'renombrar la carpeta');
  return JSON.parse(response.getContentText());
}
function eliminarCarpeta(session,folderId){
  const identity=requireAdminSession_(session);
  const folder=manageableRootFolder_(folderId);
  const response=driveApi_('files/'+encodeURIComponent(folder.id)+'?supportsAllDrives=true&fields='+encodeURIComponent('id,name,trashed'),{
    method:'patch',contentType:'application/json',payload:JSON.stringify({trashed:true})
  });
  if(response.getResponseCode()<200||response.getResponseCode()>=300)throwDriveError_(response,'mover la carpeta a la papelera');
  const result=JSON.parse(response.getContentText());
  recordTrashEvent_(result,actorLabel_(session,identity.uid),'trashed');
  return {id:result.id,name:result.name,trashed:result.trashed===true};
}
function moverArchivo(session,fileId,destinationFolderId){
  // Los tres roles activos pueden mover archivos dentro de la biblioteca.
  validSession_(session);
  const file=allowedFile_(String(fileId||''),false);
  if(file.mimeType==='application/vnd.google-apps.folder')
    throw Error('Esta acción mueve archivos, no carpetas.');
  const destination=allowedFile_(String(destinationFolderId||''),true);
  const parents=file.parents||[];
  if(parents.includes(destination.id))
    return {id:file.id,name:file.name,mimeType:file.mimeType,parents:parents,webViewLink:file.webViewLink||'',moved:false};
  if(!parents.length)throw Error('El archivo no tiene una carpeta de origen válida.');
  const query='addParents='+encodeURIComponent(destination.id)+
    '&removeParents='+encodeURIComponent(parents.join(','))+
    '&supportsAllDrives=true&fields='+encodeURIComponent('id,name,mimeType,parents,webViewLink');
  const response=driveApi_('files/'+encodeURIComponent(file.id)+'?'+query,{
    method:'patch',contentType:'application/json',payload:JSON.stringify({})
  });
  if(response.getResponseCode()<200||response.getResponseCode()>=300)
    throwDriveError_(response,'mover el archivo');
  const result=JSON.parse(response.getContentText());
  return {id:result.id,name:result.name,mimeType:result.mimeType,parents:result.parents||[],
    webViewLink:result.webViewLink||'',moved:true};
}
function trashedMeta_(id){
  if(typeof id!=='string'||!/^[A-Za-z0-9_-]{8,120}$/.test(id))throw Error('Identificador inválido.');
  const response=driveApi_('files/'+encodeURIComponent(id)+'?fields=id,name,mimeType,size,modifiedTime,parents,trashed,trashedTime,webViewLink&supportsAllDrives=true');
  if(response.getResponseCode()!==200)throw Error('El elemento de la papelera ya no está disponible.');
  return JSON.parse(response.getContentText());
}
function trashedInsideLibrary_(file,cache){
  const parents=file.parents||[];
  if(!parents.length)return {inside:false,path:''};
  const path=[];
  let id=parents[0],seen={};
  for(let i=0;i<40&&id;i++){
    if(id===LIBRARY_ROOT_)return {inside:true,path:path.reverse().join(' / ')};
    if(seen[id])break;seen[id]=true;
    let parent=cache[id];
    if(parent===undefined){
      const r=driveApi_('files/'+encodeURIComponent(id)+'?fields=id,name,mimeType,parents,trashed&supportsAllDrives=true');
      if(r.getResponseCode()!==200){cache[id]=null;break}
      try{parent=JSON.parse(r.getContentText());cache[id]=parent}catch(_){cache[id]=null;break}
    }
    if(!parent)break;
    path.push(String(parent.name||'Carpeta'));
    id=(parent.parents||[])[0]||'';
  }
  return {inside:false,path:''};
}
function trashEvent_(id){
  try{return JSON.parse(PropertiesService.getScriptProperties().getProperty('library_trash_'+id)||'null')}catch(_){return null}
}
function actorLabel_(session,uid){
  try{
    const raw=CacheService.getScriptCache().get('library_'+session),identity=JSON.parse(raw||'{}');
    const part=String(identity.token||'').split('.')[1];
    if(part){
      const payload=JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(part)).getDataAsString());
      if(payload.email)return String(payload.email);
    }
  }catch(_){}
  return String(uid||'Usuario');
}
function recordTrashEvent_(file,actor,action){
  try{
    const props=PropertiesService.getScriptProperties();
    const record={id:file.id,name:file.name,action:action,actor:String(actor||'Usuario'),at:new Date().toISOString()};
    props.setProperty('library_trash_'+file.id,JSON.stringify(record));
  }catch(error){console.error('No se pudo guardar el registro de papelera para '+file.id+': '+error.message)}
}
function listarPapelera(session,pageToken){
  validSession_(session);
  const cache={},q='trashed = true';
  const params={q:q,fields:'nextPageToken,files(id,name,mimeType,size,modifiedTime,trashedTime,parents,webViewLink)',pageSize:1000,
    supportsAllDrives:true,includeItemsFromAllDrives:true,orderBy:'modifiedTime desc'};
  if(pageToken)params.pageToken=String(pageToken);
  const query=Object.keys(params).map(k=>encodeURIComponent(k)+'='+encodeURIComponent(params[k])).join('&');
  const response=driveApi_('files?'+query);
  if(response.getResponseCode()!==200)throwDriveError_(response,'leer la papelera');
  const data=JSON.parse(response.getContentText()),files=[];
  for(const file of data.files||[]){
    const location=trashedInsideLibrary_(file,cache);
    if(!location.inside)continue;
    const event=trashEvent_(file.id);
    files.push({id:file.id,name:file.name,mimeType:file.mimeType,size:Number(file.size)||0,
      trashedTime:file.trashedTime||'',parentPath:location.path,webViewLink:file.webViewLink||'',
      deletedBy:event?.actor||'',deletedAt:event?.at||file.trashedTime||file.modifiedTime||''});
  }
  return {files:files,nextPageToken:data.nextPageToken||''};
}
function eliminarArchivo(session,fileId){
  const uid=validSession_(session),actor=actorLabel_(session,uid);
  const file=allowedFile_(String(fileId||''),false);
  if(file.mimeType==='application/vnd.google-apps.folder')throw Error('Las carpetas solo las puede eliminar el administrador.');
  const response=driveApi_('files/'+encodeURIComponent(file.id)+'?supportsAllDrives=true&fields='+encodeURIComponent('id,name,mimeType,parents,trashed,trashedTime'),{
    method:'patch',contentType:'application/json',payload:JSON.stringify({trashed:true})
  });
  if(response.getResponseCode()<200||response.getResponseCode()>=300)throwDriveError_(response,'enviar el archivo a la papelera');
  const result=JSON.parse(response.getContentText());recordTrashEvent_(result,actor,'trashed');
  return {id:result.id,name:result.name,trashed:result.trashed===true};
}
function restaurarElemento(session,fileId){
  const uid=validSession_(session),actor=actorLabel_(session,uid),file=trashedMeta_(String(fileId||'')),location=trashedInsideLibrary_(file,{});
  if(!file.trashed||!location.inside)throw Error('El elemento no está en la papelera de la biblioteca.');
  const response=driveApi_('files/'+encodeURIComponent(file.id)+'?supportsAllDrives=true&fields='+encodeURIComponent('id,name,mimeType,parents,trashed'),{
    method:'patch',contentType:'application/json',payload:JSON.stringify({trashed:false})
  });
  if(response.getResponseCode()<200||response.getResponseCode()>=300)throwDriveError_(response,'restaurar el elemento');
  const result=JSON.parse(response.getContentText());recordTrashEvent_(result,actor,'restored');
  return {id:result.id,name:result.name,trashed:false};
}
function eliminarDefinitivamente(session,fileId){
  requireAdminSession_(session);
  const file=trashedMeta_(String(fileId||'')),location=trashedInsideLibrary_(file,{});
  if(!file.trashed||!location.inside)throw Error('El elemento no está en la papelera de la biblioteca.');
  const response=driveApi_('files/'+encodeURIComponent(file.id)+'?supportsAllDrives=true',{
    method:'delete'
  });
  if(response.getResponseCode()!==204&&response.getResponseCode()!==200)
    throwDriveError_(response,'eliminar definitivamente el elemento');
  try{PropertiesService.getScriptProperties().deleteProperty('library_trash_'+file.id)}catch(_){}
  return {id:file.id,name:file.name,deleted:true};
}
function listarSubcarpetasDestino(session,parentFolderId){
  validSession_(session);
  const parent=String(parentFolderId||LIBRARY_ROOT_);
  const info=allowedFile_(parent,true);
  const q="'"+parent+"' in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder'";
  const params={q:q,fields:'nextPageToken,files(id,name)',pageSize:1000,orderBy:'name',supportsAllDrives:true,includeItemsFromAllDrives:true};
  const query=Object.keys(params).map(key=>encodeURIComponent(key)+'='+encodeURIComponent(params[key])).join('&');
  const response=driveApi_('files?'+query);
  if(response.getResponseCode()!==200)throwDriveError_(response,'listar las carpetas destino');
  const data=JSON.parse(response.getContentText());
  return {parent:{id:info.id,name:info.name||'Biblioteca'},folders:(data.files||[]).map(folder=>({id:folder.id,name:folder.name}))};
}
function listarCarpetasDestino(session){
  validSession_(session);allowedFile_(LIBRARY_ROOT_,true);
  const results=[],queue=[{id:LIBRARY_ROOT_,path:''}],seen={};
  while(queue.length&&results.length<5000){
    const current=queue.shift();
    if(seen[current.id])continue;seen[current.id]=true;
    let pageToken='';
    do{
      const q="'"+current.id+"' in parents and trashed = false and mimeType = 'application/vnd.google-apps.folder'";
      const params={q:q,fields:'nextPageToken,files(id,name)',pageSize:1000,orderBy:'name',
        supportsAllDrives:true,includeItemsFromAllDrives:true};
      if(pageToken)params.pageToken=pageToken;
      const query=Object.keys(params).map(k=>encodeURIComponent(k)+'='+encodeURIComponent(params[k])).join('&');
      const response=driveApi_('files?'+query);
      if(response.getResponseCode()!==200)throwDriveError_(response,'listar las carpetas destino');
      const data=JSON.parse(response.getContentText());
      for(const folder of data.files||[]){
        const path=current.path?current.path+' / '+folder.name:folder.name;
        results.push({id:folder.id,name:folder.name,path:path});
        queue.push({id:folder.id,path:path});
      }
      pageToken=data.nextPageToken||'';
    }while(pageToken);
  }
  return {folders:results,limited:queue.length>0};
}
function infoArchivo(session,fileId){
  validSession_(session);
  const file=allowedFile_(fileId,false);
  if(file.mimeType==='application/vnd.google-apps.folder')throw Error('Seleccioná un documento.');
  return {id:file.id,name:file.name,mimeType:file.mimeType,size:Number(file.size)||0,webViewLink:file.webViewLink||''};
}
function bloqueArchivo(session,fileId,start){
  validSession_(session);
  const file=allowedFile_(fileId,false);
  const size=Number(file.size)||0;
  const offset=Number(start);
  if(!Number.isInteger(offset)||offset<0||offset>=size)throw Error('Bloque fuera de rango.');
  if(file.mimeType.startsWith('application/vnd.google-apps.'))throw Error('Para documentos nativos de Google se necesita una exportación especial.');
  const end=Math.min(size-1,offset+MAX_CHUNK_-1);
  const res=driveApi_('files/'+encodeURIComponent(fileId)+'?alt=media&supportsAllDrives=true',
    {headers:{Range:'bytes='+offset+'-'+end}});
  const status=res.getResponseCode();
  if(status!==206&&!(status===200&&offset===0&&size<=MAX_CHUNK_))
    throw Error('Drive no permitió descargar una parte del archivo ('+status+').');
  const bytes=res.getContent();
  if(bytes.length>MAX_CHUNK_)throw Error('Bloque demasiado grande.');
  return {base64:Utilities.base64Encode(bytes),start:offset,length:bytes.length,size:size};
}


// Vista PDF para documentos nativos de Google y archivos Word, sin abrir Drive aparte.
function exportarDocumentoPDF(session,fileId){
  validSession_(session);
  const file=allowedFile_(fileId,false);
  const tipos={
    'application/vnd.google-apps.document':true,
    'application/vnd.google-apps.spreadsheet':true,
    'application/vnd.google-apps.presentation':true
  };
  if(tipos[file.mimeType]){
    const response=driveApi_('files/'+encodeURIComponent(fileId)+'/export?mimeType='+encodeURIComponent('application/pdf'));
    if(response.getResponseCode()!==200)throw Error('No se pudo generar el PDF ('+response.getResponseCode()+').');
    const data=response.getContent();
    if(data.length>7*1024*1024)throw Error('El documento supera el tamaño admitido para conversión directa.');
    return {name:file.name+'.pdf',mimeType:'application/pdf',size:data.length,base64:Utilities.base64Encode(data)};
  }
  const wordTypes={
    'application/msword':true,
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document':true
  };
  const lowerName=String(file.name||'').toLowerCase();
  const isDoc=wordTypes[file.mimeType]||/\.doc$/.test(lowerName);
  const isDocx=file.mimeType==='application/vnd.openxmlformats-officedocument.wordprocessingml.document'||/\.docx$/.test(lowerName);
  if(!isDoc&&!isDocx)throw Error('No se admite exportar este formato como PDF.');
  const fileSize=Number(file.size)||0;
  if(fileSize<=0||fileSize>15*1024*1024)throw Error('El documento Word debe pesar menos de 15 MB para abrirlo en el lector.');
  const source=driveApi_('files/'+encodeURIComponent(fileId)+'?alt=media&supportsAllDrives=true');
  if(source.getResponseCode()!==200)throw Error('No se pudo leer el documento Word ('+source.getResponseCode()+').');
  const boundary='taller_word_'+Utilities.getUuid().replace(/-/g,'');
  const metadata=JSON.stringify({name:'Vista temporal Taller '+file.id,mimeType:'application/vnd.google-apps.document'});
  const sourceMime=isDocx?'application/vnd.openxmlformats-officedocument.wordprocessingml.document':'application/msword';
  const prefix=Utilities.newBlob('--'+boundary+'\\r\\nContent-Type: application/json; charset=UTF-8\\r\\n\\r\\n'+metadata+'\\r\\n--'+boundary+'\\r\\nContent-Type: '+sourceMime+'\\r\\n\\r\\n').getBytes();
  const suffix=Utilities.newBlob('\\r\\n--'+boundary+'--').getBytes();
  const payload=prefix.concat(source.getContent()).concat(suffix);
  let temporaryId='';
  try{
    const uploaded=UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id',{
      method:'post',contentType:'multipart/related; boundary='+boundary,payload:payload,
      headers:{Authorization:'Bearer '+ScriptApp.getOAuthToken()},muteHttpExceptions:true
    });
    if(uploaded.getResponseCode()<200||uploaded.getResponseCode()>=300)
      throw Error('Google Drive no pudo convertir el archivo Word ('+uploaded.getResponseCode()+').');
    temporaryId=JSON.parse(uploaded.getContentText()).id||'';
    if(!temporaryId)throw Error('Google Drive no devolvió el documento convertido.');
    const converted=driveApi_('files/'+encodeURIComponent(temporaryId)+'/export?mimeType='+encodeURIComponent('application/pdf'));
    if(converted.getResponseCode()!==200)throw Error('No se pudo generar la vista PDF del documento Word ('+converted.getResponseCode()+').');
    const data=converted.getContent();
    if(data.length>7*1024*1024)throw Error('El PDF convertido supera el tamaño admitido para lectura.');
    return {name:file.name+'.pdf',mimeType:'application/pdf',size:data.length,base64:Utilities.base64Encode(data)};
  }finally{
    if(temporaryId){
      const removed=driveApi_('files/'+encodeURIComponent(temporaryId)+'?supportsAllDrives=true',{method:'delete'});
      if(removed.getResponseCode()!==204&&removed.getResponseCode()!==200)
        console.error('No se pudo eliminar el documento temporal de vista '+temporaryId+' ('+removed.getResponseCode()+').');
    }
  }
}
  validSession_(session);
  const file=allowedFile_(fileId,false);
  const tipos={
    'application/vnd.google-apps.document':true,
    'application/vnd.google-apps.spreadsheet':true,
    'application/vnd.google-apps.presentation':true
  };
  if(!tipos[file.mimeType])throw Error('No se admite exportar este formato como PDF.');
  const url='files/'+encodeURIComponent(fileId)+'/export?mimeType='+encodeURIComponent('application/pdf');
  const response=driveApi_(url);
  if(response.getResponseCode()!==200)throw Error('No se pudo generar el PDF ('+response.getResponseCode()+').');
  const data=response.getContent();
  if(data.length>7*1024*1024)throw Error('El documento supera el tamaño admitido para conversión directa.');
  return {name:file.name+'.pdf',mimeType:'application/pdf',size:data.length,base64:Utilities.base64Encode(data)};
}

// Todas las operaciones de lectura verifican sesión y pertenencia a la biblioteca.
function metadatosArchivo(session,fileId,preparePdf){
  validSession_(session);
  const file=allowedFile_(fileId,false);
  if(preparePdf===true&&file.mimeType==='application/pdf')file.initialChunks=primerosBloquesPDF_(file);
  return file;
}
function primerosBloquesPDF_(file){
  const size=Number(file.size);
  if(!Number.isSafeInteger(size)||size<=0)throw Error('El PDF no tiene un tamaño válido.');
  const tail=Math.floor((size-1)/MAX_CHUNK_)*MAX_CHUNK_;
  const starts=tail>0?[0,tail]:[0];
  const token=ScriptApp.getOAuthToken();
  const responses=UrlFetchApp.fetchAll(starts.map(start=>({
    url:'https://www.googleapis.com/drive/v3/files/'+encodeURIComponent(file.id)+'?alt=media&supportsAllDrives=true',
    method:'get',muteHttpExceptions:true,
    headers:{Authorization:'Bearer '+token,Range:'bytes='+start+'-'+Math.min(size-1,start+MAX_CHUNK_-1)}
  })));
  return responses.map((response,i)=>{
    const start=starts[i],length=Math.min(MAX_CHUNK_,size-start),status=response.getResponseCode();
    if(status!==206&&!(status===200&&start===0&&size<=MAX_CHUNK_))throw Error('Drive no permitió preparar el PDF ('+status+').');
    const bytes=response.getContent();
    if(bytes.length!==length)throw Error('Llegó un fragmento incompleto del PDF.');
    return {start,length,size,base64:Utilities.base64Encode(bytes)};
  });
}
function consultarArchivos(session,params){
  validSession_(session);params=params||{};
  const q=String(params.q||'trashed = false');
  if(q.length>4096)throw Error('La consulta es demasiado larga.');
  const query={q:q,fields:'nextPageToken,files(id,name,mimeType,size,modifiedTime,parents,webViewLink)',pageSize:Math.max(1,Math.min(1000,Number(params.pageSize)||1000)),supportsAllDrives:true,includeItemsFromAllDrives:true};
  if(params.pageToken)query.pageToken=String(params.pageToken);
  if(params.orderBy)query.orderBy=String(params.orderBy).slice(0,80);
  const encoded=Object.keys(query).map(k=>encodeURIComponent(k)+'='+encodeURIComponent(query[k])).join('&');
  const response=driveApi_('files?'+encoded);
  if(response.getResponseCode()!==200)throw Error('No se pudo consultar la biblioteca ('+response.getResponseCode()+').');
  const data=JSON.parse(response.getContentText()),parents={};
  const files=(data.files||[]).filter(file=>{
    let current=file;const seen={};
    for(let i=0;i<40;i++){
      if(current.id===LIBRARY_ROOT_)return true;
      const parent=(current.parents||[])[0];if(!parent||seen[parent])return false;seen[parent]=true;
      try{current=parents[parent]||(parents[parent]=meta_(parent))}catch(_){return false}
    }
    return false;
  });
  return {files:files,nextPageToken:data.nextPageToken||''};
}
function verificarBibliotecaServidor_(){
  allowedFile_(LIBRARY_ROOT_,true);
  if(!doPost({parameter:{}}).getContent().includes('Acceso a la biblioteca no autorizado'))throw Error('La protección de acceso no funciona.');
  console.log('Biblioteca accesible; solicitudes sin sesión rechazadas.');
}
function exportarDocumentoTexto(session,fileId){
  validSession_(session);const file=allowedFile_(fileId,false);
  if(file.mimeType!=='application/vnd.google-apps.document')throw Error('Este archivo no se puede exportar como texto.');
  const response=driveApi_('files/'+encodeURIComponent(fileId)+'/export?mimeType=text%2Fplain');
  if(response.getResponseCode()!==200)throw Error('No se pudo leer el texto del documento.');
  const text=response.getContentText();if(text.length>7*1024*1024)throw Error('El texto supera el tamaño admitido.');
  return text;
}

