import { Netmask } from 'netmask';
import ipRegex from 'ip-regex';

const PRIVATE_RANGES_IPv6 = [
    '::1/128', // loopback
    '64:ff9b:1::/48', // local 4-to-6 translation
    'fc00::/7', // Unique Local Address (ULA)
    'fe80::/10', // Link-Local Address (LLA)
];

const PRIVATE_RANGES_IPV4 = [
    '127.0.0.0/8', // loopback
    '10.0.0.0/8', // private local network
    '100.64.0.0/10', // CGNAT & VPN
    '169.254.0.0/16', // link-local
    '172.16.0.0/12', // private local network
    '192.0.0.0/24', // private protocol network
    '192.168.0.0/16', // private local network
    '198.18.0.0/15', // private benchmark network
];

const NETMASKS_IPV4 = PRIVATE_RANGES_IPV4.map(mask => new Netmask(mask));
const NETMASKS_IPv6 = PRIVATE_RANGES_IPv6.map(mask => new Netmask(mask));

export default ip => {
    const NETMASKS = ipRegex.v4({exact: true}).test(ip) ? NETMASKS_IPV4 : NETMASKS_IPv6;

    for (let i = 0; i < NETMASKS.length; i++) {
        if (NETMASKS[i].contains(ip)) return true;
    }
    return false;
}
