// Test-only second HTML entry. Never part of the production npm run build.
import {build} from 'vite';
await build({build:{outDir:'.test-artifacts/exchange-web',rollupOptions:{input:{app:'index.html',fixture:'tests/fixtures/exchange.html'}}}});
