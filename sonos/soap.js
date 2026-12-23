// One UPnP call to a speaker.
const xml = require('./xml');

const SERVICES = {
  AVTransport: '/MediaRenderer/AVTransport/Control',
  RenderingControl: '/MediaRenderer/RenderingControl/Control',
  GroupRenderingControl: '/MediaRenderer/GroupRenderingControl/Control',
  ContentDirectory: '/MediaServer/ContentDirectory/Control',
  ZoneGroupTopology: '/ZoneGroupTopology/Control',
};
const FAULTS = {
  701: 'not possible right now', 711: 'no such track or position', 712: 'play mode not supported here',
  714: 'unsupported file type', 716: 'track not found', 800: 'only the group\'s main room can do that',
};

class SonosError extends Error {
  constructor(message, code) { super(message); this.name = 'SonosError'; this.code = code; }
}

// base: "http://192.168.1.20:1400". Resolves to { ArgumentName: text }
async function call(base, service, action, args = {}, timeout = 5000) {
  const type = `urn:schemas-upnp-org:service:${service}:1`;
  const body = Object.entries(args).map(([k, v]) => `<${k}>${xml.escape(v)}</${k}>`).join('');
  let res, reply;
  try {
    res = await fetch(base + SERVICES[service], {
      method: 'POST',
      headers: { 'Content-Type': 'text/xml; charset="utf-8"', SOAPACTION: `"${type}#${action}"` },
      body: '<?xml version="1.0" encoding="utf-8"?><s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" '
        + 's:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/"><s:Body>'
        + `<u:${action} xmlns:u="${type}">${body}</u:${action}></s:Body></s:Envelope>`,
      signal: AbortSignal.timeout(timeout),
    });
    reply = xml.parse(await res.text());
  } catch (e) {
    throw new SonosError(e.name === 'TimeoutError' ? 'speaker did not answer' : 'speaker unreachable', 'NETWORK');
  }
  if (!res.ok) {
    const code = Number(xml.text(reply, 'errorCode')) || res.status;
    throw new SonosError(FAULTS[code] || `Sonos error ${code}`, code);
  }
  const out = xml.find(reply, action + 'Response');
  return Object.fromEntries((out?.children || []).map(c => [c.name, c.text]));
}

module.exports = { call, SonosError };
