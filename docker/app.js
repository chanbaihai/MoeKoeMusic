#!/usr/bin/env node
import { Readable } from 'node:stream';
import express from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { startService } from 'kugoumusicapi';
import packageJson from './package.json' with { type: 'json' };

const OFFLINE_HOST = /(^|\.)(kugou\.com|kgimg\.com|kugou\.net|kgidc\.cn|alicdn\.com|aliyuncs\.com|myqcloud\.com|akamaized\.net|bsccdn\.net)$/i;

const { name, version } = packageJson;
const webPort = Number(process.env.WEB_PORT || 8080);
const apiPort = Number(process.env.PORT || 6521);

const app = express();

if(Number(process.env.set_custom_headers || 1) !== 0) app.use((req, res, next) => {
	res.set({
		Server: `${name}/${version}`,
		'X-Powered-By': name
	});
	next();
});

app.use(express.static('dist'));

const readTargetUrl = (req) => {
	if (typeof req.body?.url === 'string' && req.body.url) return req.body.url;
	if (typeof req.query.url === 'string' && req.query.url) return req.query.url;
	return '';
};

const proxyOfflineAudio = async (req, res) => {
	try {
		const raw = readTargetUrl(req);
		const target = new URL(raw);
		if (!['http:', 'https:'].includes(target.protocol) || !OFFLINE_HOST.test(target.hostname)) {
			res.status(403).json({ status: 403, message: 'host not allowed', host: target.hostname });
			return;
		}
		const upstream = await fetch(target.href, {
			redirect: 'follow',
			headers: {
				'User-Agent': req.headers['user-agent'] || 'Mozilla/5.0',
				'Referer': 'https://www.kugou.com/',
				'Origin': 'https://www.kugou.com',
				'Accept': '*/*'
			}
		});
		if (!upstream.ok || !upstream.body) {
			res.status(upstream.status || 502).end();
			return;
		}
		res.setHeader('Content-Type', upstream.headers.get('content-type') || 'application/octet-stream');
		const length = upstream.headers.get('content-length');
		if (length) res.setHeader('Content-Length', length);
		res.setHeader('Cache-Control', 'no-store');
		Readable.fromWeb(upstream.body).pipe(res);
	} catch (_error) {
		if (!res.headersSent) res.status(502).json({ status: 502, message: 'offline proxy failed' });
	}
};

const jsonUrl = express.json({ limit: '32kb' });
app.post('/api/media/offline', jsonUrl, proxyOfflineAudio);
app.post('/media/offline', jsonUrl, proxyOfflineAudio);
app.get('/api/media/offline', proxyOfflineAudio);
app.get('/media/offline', proxyOfflineAudio);

app.use('/api', createProxyMiddleware({
	target: `http://127.0.0.1:${apiPort}`
}));

app.use((req, res) => {
	res.status(403).send({ status: 403, message: 'Forbidden' });
	return;
});

startService().then(() => {
	app.listen(webPort, () => {
		console.log(`(OwO) MoeKoe Music Docker running @ http://127.0.0.1:${webPort}`);
	});
}).catch(e => { throw e; });

process.once('uncaughtException', e => {
	console.error('(XwX) Oops, a fatal error occurred. process will be close\n', e);
	process.exit(1);
});

process.on('SIGINT', () => {
	console.log('(u.u) See you next time');
	process.exit(0);
});
