import { mkdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';

const mirror = 'https://raw.githubusercontent.com/ethereum/solc-bin/gh-pages/windows-amd64/';
const filename = 'solc-windows-amd64-v0.8.30+commit.73712a01.exe';
const expected = 'ccbd3ed44d5fbd26fe039702d403421f1212d2e8752e3cbe3bfd074986911586';
const response = await fetch(mirror + filename, { signal: AbortSignal.timeout(120000) });
if (!response.ok) throw Error('Solidity compiler download failed (' + response.status + ')');
const bytes = Buffer.from(await response.arrayBuffer());
if (createHash('sha256').update(bytes).digest('hex') !== expected) throw Error('Solidity compiler checksum mismatch');
const directory = new URL('../../.tools/', import.meta.url);
await mkdir(directory, { recursive: true });
await writeFile(new URL('solc-0.8.30.exe', directory), bytes);
console.log('Verified Solidity 0.8.30 at .tools/solc-0.8.30.exe');
