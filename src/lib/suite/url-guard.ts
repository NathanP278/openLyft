// Strict SSRF URL guard for server-to-server openSuite bridge requests.

export type PeerUrlValidation =
  | { ok: true; url: URL }
  | { ok: false; reason: string };

const METADATA_HOSTS = new Set([
  '169.254.169.254',
  'metadata.google.internal',
  'metadata.goog',
  '100.100.100.200',
  'fd00:ec2::254',
]);

function parseIpv4Octets(host: string): [number, number, number, number] | null {
  const parts = host.split('.');
  if (parts.length !== 4) return null;
  const nums: number[] = [];
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const n = Number(p);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return [nums[0], nums[1], nums[2], nums[3]];
}

function extractMappedIpv4FromIpv6(host: string): [number, number, number, number] | null {
  // Handle ::ffff:a.b.c.d (dotted) and WHATWG URL normalized ::ffff:XXXX:XXXX (hex)
  // Also handle NAT64 64:ff9b::XXXX:XXXX / 64:ff9b::a.b.c.d
  const lower = host.toLowerCase();
  const mappedPrefix = lower.startsWith('::ffff:')
    ? lower.slice('::ffff:'.length)
    : lower.startsWith('64:ff9b::')
      ? lower.slice('64:ff9b::'.length)
      : null;
  if (!mappedPrefix) return null;

  const dotted = parseIpv4Octets(mappedPrefix);
  if (dotted) return dotted;

  const hexPair = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(mappedPrefix);
  if (hexPair) {
    const hi = parseInt(hexPair[1], 16);
    const lo = parseInt(hexPair[2], 16);
    return [(hi >> 8) & 0xff, hi & 0xff, (lo >> 8) & 0xff, lo & 0xff];
  }
  return null;
}

function isLinkLocalOrMetadataHost(host: string): boolean {
  if (METADATA_HOSTS.has(host)) return true;

  // IPv6 link-local fe80::/10 (fe80..febf)
  if (/^fe[89ab][0-9a-f]:/i.test(host)) return true;

  const ipv4 = parseIpv4Octets(host) ?? extractMappedIpv4FromIpv6(host);
  if (ipv4 && ipv4[0] === 169 && ipv4[1] === 254) return true;

  return false;
}

function isPrivateIpv4([a, b]: [number, number, number, number]): boolean {
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true; // multicast / reserved
  return false;
}

function isPrivateOrLocalHost(host: string): boolean {
  if (!host) return true;
  if (isLinkLocalOrMetadataHost(host)) return true;
  if (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return true;
  }

  // Integer / hex / octal IP tricks (e.g., 2130706433, 0x7f000001)
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(host)) return true;

  // IPv6 literals
  if (host.includes(':')) {
    if (
      host === '::1' ||
      host === '::' ||
      /^fe[89ab][0-9a-f]:/i.test(host) ||
      /^f[cd][0-9a-f]{0,2}:/i.test(host) ||
      host.startsWith('64:ff9b:')
    ) {
      return true;
    }
    if (host.startsWith('::ffff:')) {
      const mapped = extractMappedIpv4FromIpv6(host);
      return mapped ? isPrivateIpv4(mapped) : true;
    }
    return false;
  }

  const ipv4 = parseIpv4Octets(host);
  if (ipv4) return isPrivateIpv4(ipv4);

  // Reject single-label hostnames (e.g., Docker service names like "opencalory") unless private allowed
  if (!host.includes('.')) return true;

  return false;
}

export function isAllowPrivatePeerEnv(): boolean {
  const raw = process.env.OPENCALORY_ALLOW_PRIVATE_URL?.trim().toLowerCase();
  return raw === '1' || raw === 'true' || raw === 'yes';
}

export function validatePeerUrl(
  rawUrl: string,
  allowPrivate = false,
): PeerUrlValidation {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, reason: 'Peer URL is empty.' };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, reason: 'Peer URL is not a valid URL.' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'Peer URL must not embed credentials.' };
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, reason: 'Peer URL must use HTTPS.' };
  }

  // Strip surrounding IPv6 brackets and trailing DNS root dots (e.g. "localhost.", "metadata.google.internal.")
  const host = parsed.hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');

  if (!host) {
    return { ok: false, reason: 'Peer URL is missing a valid hostname.' };
  }

  if (isLinkLocalOrMetadataHost(host)) {
    return { ok: false, reason: 'Cloud metadata and link-local addresses are blocked.' };
  }

  if (!allowPrivate) {
    if (parsed.protocol !== 'https:') {
      return {
        ok: false,
        reason: 'OPENCALORY_URL must use HTTPS unless OPENCALORY_ALLOW_PRIVATE_URL=1 is set.',
      };
    }
    if (isPrivateOrLocalHost(host)) {
      return {
        ok: false,
        reason: 'Private, loopback, and internal peer hosts are blocked unless OPENCALORY_ALLOW_PRIVATE_URL=1 is set.',
      };
    }
  }

  return { ok: true, url: parsed };
}
