const {AndroidConfig,withAndroidManifest,withFinalizedMod,withStringsXml}=require('expo/config-plugins');
const fs=require('node:fs/promises');
const path=require('node:path');

module.exports=function withMiloBranding(config){
  // Optional single Wi-Fi host for the encrypted assistant bridge on release builds.
  const host=process.env.MILO_ASSISTANT_LAN_IP;
  if(host && (!/^(?:10\.\d+|192\.168|172\.(?:1[6-9]|2\d|3[01]))\.\d+\.\d+$/.test(host)
    || host.split('.').some(part=>+part>255))) throw Error('MILO_ASSISTANT_LAN_IP must be a private IPv4 address');
  const label=config.name+' by '+require('../package.json').author;
  config=withStringsXml(config,mod=>{
    mod.modResults=AndroidConfig.Strings.setStringItem([
      {$:{name:'milo_install_label'},_:label}
    ],mod.modResults);
    return mod;
  });
  config=withAndroidManifest(config,mod=>{
    const {getMainApplicationOrThrow,getMainActivityOrThrow}=AndroidConfig.Manifest;
    getMainApplicationOrThrow(mod.modResults).$['android:label']='@string/milo_install_label';
    if(host) getMainApplicationOrThrow(mod.modResults).$['android:networkSecurityConfig']='@xml/milo_network';
    getMainActivityOrThrow(mod.modResults).$['android:label']='@string/app_name';
    return mod;
  });
  // Fit the eyes and the small sparkle inside Android's circular icon mask.
  // Let Expo generate the foreground bitmaps for every screen density.
  return withFinalizedMod(config,['android',async mod=>{
    const res=path.join(mod.modRequest.platformProjectRoot,'app/src/main/res');
    if(host){
      await fs.mkdir(path.join(res,'xml'),{recursive:true});
      await fs.writeFile(path.join(res,'xml/milo_network.xml'),
        '<network-security-config><base-config cleartextTrafficPermitted="false"/>'+
        '<domain-config cleartextTrafficPermitted="true"><domain>'+host+'</domain></domain-config></network-security-config>');
    }
    const xml=`<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/iconBackground"/>
    <foreground>
        <inset android:drawable="@mipmap/ic_launcher_foreground" android:inset="11%"/>
    </foreground>
</adaptive-icon>
`;
    for(const name of ['ic_launcher','ic_launcher_round']){
      await fs.writeFile(path.join(res,'mipmap-anydpi-v26',name+'.xml'),xml);
    }
    return mod;
  }]);
};
