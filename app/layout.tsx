import type { Metadata, Viewport } from 'next'
import '@fontsource/linden-hill/400.css'
import './globals.css'
import Curtain from '@/components/Curtain'
import Reveals from '@/components/Reveals'
import { site as config } from '@/site.config'

const site =
  process.env.SITE_URL ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : 'http://localhost:3000')

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: config.name, template: `%s · ${config.name}` },
  description: config.description,
}

export const viewport: Viewport = { themeColor: '#ffffff', width: 'device-width', initialScale: 1 }

// Inline script that runs before hydration: marks the home-screen app (html.app), sets data-loaded on .frame/.hero images when they load or
// fail (load events don't reach window, so it listens on document in the capture phase). Images ready
// within 150 ms of insertion also get data-quick, which skips the fade.
const photoLoaded = `document.documentElement.classList.add('js');
if(navigator.standalone||matchMedia('(display-mode: standalone)').matches)document.documentElement.classList.add('app');
(function(){var Q=150;
function mark(i,quick){if(quick)i.setAttribute('data-quick','');i.setAttribute('data-loaded','')}
function seen(i){if(i.__t)return;i.__t=performance.now();if(i.complete&&i.naturalWidth)mark(i,true)}
['load','error'].forEach(function(t){document.addEventListener(t,function(e){var i=e.target;if(i&&i.tagName==='IMG'&&i.closest('.frame,.hero'))mark(i,performance.now()-(i.__t||0)<Q)},true)});
new MutationObserver(function(rs){for(var a=0;a<rs.length;a++){var ns=rs[a].addedNodes;for(var b=0;b<ns.length;b++){var n=ns[b];if(n.nodeType!==1)continue;if(n.tagName==='IMG'){if(n.closest('.frame,.hero'))seen(n)}else if(n.querySelectorAll){var is=n.querySelectorAll('.frame img,.hero img');for(var c=0;c<is.length;c++)seen(is[c])}}}}).observe(document.documentElement,{childList:true,subtree:true});
})();`

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: photoLoaded }} />
        <noscript><style>{'.curtain{display:none}'}</style></noscript>
        <link rel="preload" href="/loading.webp" as="image" fetchPriority="high" />
      </head>
      <body>
        <Curtain />
        <Reveals />
        {children}
      </body>
    </html>
  )
}
