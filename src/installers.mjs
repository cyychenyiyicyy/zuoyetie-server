import {readFileSync} from 'node:fs';

function render(platform, {version,origin,orgName,publicKey,classId,inviteCode,autoProvision=true,assetUrl,assetSha256}) {
  const cfg = Buffer.from(JSON.stringify({version:2,serverUrl:origin,orgName,
    signingPublicKey:publicKey,classId,autoProvision})).toString('base64');
  const values = {cfg, version:version || '', invite:inviteCode || '', url:assetUrl || '', sha:assetSha256 || ''};
  return readFileSync(new URL('./install.' + platform, import.meta.url),'utf8').replaceAll('\r\n','\n')
    .replace(/@@(cfg|invite|url|sha|version)@@/g, (_,key) => {
      const raw=String(values[key]).replace(/[\r\n]/g,'');
      return raw.replaceAll("'", platform==='sh' ? "'\\''" : "''");
    });
}
export const buildLinuxInstallScript = options => render('sh', options);
export const buildWindowsInstallScript = options => render('ps1', options);
