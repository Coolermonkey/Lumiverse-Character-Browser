// Reviewed GitHub release digests; changing the browser build requires reviewing
// this catalog too. These pin release artifacts, not the publisher's identity.
export const VERIFIED_BROWSER_BUILD='158.0.1-beta.41';
const hashes:Record<string,string>={
 'lin.arm64':'60e25f6eb95e13d9ec655bc02913d51057e669cb31542e6ace9d2190ab5380af',
 'lin.x86_64':'3f2eb1d0451fa58e45e43e55f5e6181565069791ae60c0574f0ceb1f01341c33',
 'mac.arm64':'9038f86d666c9780b6fff199d488737b8596c01f24e3e517845a0ecfb0cf8add',
 'mac.x86_64':'1afd6caa1e82caa41a4f56d8519f673e36b0835700b1c9c904e78a84c5711f3a',
 'win.i686':'5c6b4e57764ff6caa568c6ce77a01c03c7ad5da560c3e22097def2c28235f09d',
 'win.x86_64':'2644bd14f1cc345c768f6a70b576bcc87eb3d0bf0df54856d6fe0bbc3027515f',
};
export function requireVerifiedBrowserAsset(build:string,asset:{url:string;sha256?:string;version:{fullString:string}},os:string,arch:string){
 const expected=hashes[os+'.'+arch];
 if(build!==VERIFIED_BROWSER_BUILD||asset.version.fullString!==build||!expected)throw Error('This browser build is not approved for this platform.');
 const url='https://github.com/daijro/camoufox/releases/download/v'+build+'/camoufox-'+build+'-'+os+'.'+arch+'.zip';
 if(asset.url!==url)throw Error('Browser download did not match the approved release.');
 if(!asset.sha256||!/^[a-f0-9]{64}$/i.test(asset.sha256)||asset.sha256.toLowerCase()!==expected)throw Error('Browser download verification is unavailable or does not match the approved release. Please retry later.');
 return expected;
}
