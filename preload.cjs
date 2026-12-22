const {contextBridge,ipcRenderer,webUtils}=require('electron');
contextBridge.exposeInMainWorld('studio',{
 request:(method,params)=>ipcRenderer.invoke('engine',method,params),
 choosePhotos:()=>ipcRenderer.invoke('choose-photos'),
 chooseBrandLogo:()=>ipcRenderer.invoke('choose-brand-logo'),
 chooseLogo:()=>ipcRenderer.invoke('choose-logo'),
 chooseFolder:()=>ipcRenderer.invoke('choose-folder'),
 chooseIdentify:()=>ipcRenderer.invoke('choose-identify'),
 openGalleryFolder:(id,index)=>ipcRenderer.invoke('open-gallery-folder',id,index),
 copyGalleryLink:url=>ipcRenderer.invoke('copy-gallery-link',url),
 openGallery:url=>ipcRenderer.invoke('open-gallery',url),
 openOnlineAccount:page=>ipcRenderer.invoke('open-online-account',page),
 shareClientMessage:(channel,subject,text)=>ipcRenderer.invoke('share-client-message',channel,subject,text),
 installUpdate:()=>ipcRenderer.invoke('install-update'),
 openExport:()=>ipcRenderer.invoke('open-export'),
 immersion:active=>ipcRenderer.invoke('intro-immersion',!!active),
 filePaths:files=>files.map(f=>webUtils.getPathForFile(f)),
});
