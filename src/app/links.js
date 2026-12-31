export const cleanText = text => text.replace(/\s+/g, ' ');
export const plainText = source => cleanText(source.textContent).trim();

export function webUrl(value, base) {
    if (!value) return null;
    try {
        const url = new URL(value, base || undefined);
        return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
    } catch { return null; }
}

export function fileNameOf(address) {
    const name = address.split(/[?#]/)[0].split('/').pop();
    try { return decodeURIComponent(name) || 'image'; } catch { return name; }
}

/** False for addresses that only this computer or its network can open. Medium and DEV cannot fetch those. */
export function isPublic(url) {
    const host = url.hostname;
    return host.includes('.') && !/(?:^|\.)(?:localhost|local|test|internal)$/.test(host)
        && !/^(?:0|10|127|169\.254|192\.168|172\.(?:1[6-9]|2\d|3[01]))\./.test(host);
}

// The campaign source names the site a link stands on, so a cross-posted link carries its new site's name.
const CAMPAIGN_SOURCE = { medium: 'medium', dev: 'devto' };

/** The address a link gets on `site`, or null when it cannot be resolved and only its text stays. */
export function linkFor(href, article, site, options) {
    if (/^mailto:/i.test(href || '')) return href;
    const url = webUrl(href, article.linkBase);
    if (!url) {
        if (href && !/^(?:#|[a-z][a-z\d+.-]*:)/i.test(href)) article.unresolved.add(href);
        return null;
    }
    if (options.renameSource && CAMPAIGN_SOURCE[site] && url.searchParams.get('utm_source')) url.searchParams.set('utm_source', CAMPAIGN_SOURCE[site]);
    return url.href;
}

/** The raw file behind a GitHub, GitLab, Codeberg or Gist page, which shows the source inside a web page. */
export function rawFileUrl(url) {
    const raw = new URL(url);
    if (raw.hostname === 'github.com') {
        const file = /^\/([^/]+\/[^/]+)\/(?:blob|raw)\/(.+)$/.exec(raw.pathname);
        return file ? new URL(`https://raw.githubusercontent.com/${file[1]}/${file[2]}`) : url;
    }
    if (raw.hostname === 'gist.github.com' && /^\/[^/]+\/[0-9a-f]+\/?$/.test(raw.pathname)) {
        return new URL('https://gist.githubusercontent.com' + raw.pathname.replace(/\/$/, '') + '/raw');
    }
    if (/\/-\/blob\//.test(raw.pathname)) raw.pathname = raw.pathname.replace('/-/blob/', '/-/raw/');
    else if (raw.hostname === 'codeberg.org') raw.pathname = raw.pathname.replace('/src/', '/raw/');
    return raw;
}
