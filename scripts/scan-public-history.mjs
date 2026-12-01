import { execFileSync, spawnSync } from 'node:child_process';

const revisions = execFileSync('git',['rev-list','--all','HEAD'],{encoding:'utf8'}).trim().split(/\s+/);
const tokenPatterns = [
  '-----BEGIN ([A-Z ]+ )?PRIVATE KEY-----',
  '(gh[pousr]_[A-Za-z0-9_]{25,}|github_pat_[A-Za-z0-9_]{40,}|AKIA[A-Z0-9]{16}|xox[bpars]-[A-Za-z0-9-]{15,})',
  '(privateKey|private_key|PRIVATE_KEY|MNEMONIC|SEED_PHRASE)[[:space:]]*[:=][[:space:]]*["\x27]?(0x[0-9a-fA-F]{64}|[a-z]+( [a-z]+){11,23})',
  '(api_key|apiKey|secret_key|client_secret)[[:space:]]*[:=][[:space:]]*["\x27][a-zA-Z0-9_+/=-]{24,}',
];
const protectedPath = /(?:^|\/)(?:\.env(?:\.(?!example$)[^/]+)?|[^/]+\.(?:pem|key|p12|pfx|keystore)|(?:wallet|credentials|secret)s?\.json)$/i;
let blocked = 0;
for (const rev of [...new Set(revisions)]) {
  const names = execFileSync('git',['ls-tree','-r','--name-only',rev],{encoding:'utf8'}).trim().split(/\r?\n/);
  for (const filename of names.filter(name=>protectedPath.test(name))) {
    console.error('Sensitive filename candidate in '+rev.slice(0,12)+' '+filename);
    blocked++;
  }
  for (const pattern of tokenPatterns) {
    const output = spawnSync('git',['grep','-I','-l','-E','-e',pattern,rev,'--'],{encoding:'utf8'});
    if (output.status!==0 && output.status!==1) throw Error('Git history scan failed');
    if (output.status===0) {
      for (const line of output.stdout.trim().split(/\r?\n/)) console.error('Credential-pattern match in '+line);
      blocked++;
    }
  }
}
console.log('Scanned '+new Set(revisions).size+' reachable commits for credential patterns and sensitive filenames.');
if (blocked) process.exitCode=1;
