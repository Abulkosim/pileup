import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Two pages:
// - index.html: the Forge Custom UI resource. Theme and font come from the Jira host.
// - preview.html: local preview only. Sets the theme itself, loads Atlassian Sans
//   from frontend/.local-fonts (never bundled), and reads ?state= and ?theme=.
export default defineConfig({
	base: './',
	plugins: [react()],
	build: {
		outDir: 'dist',
		chunkSizeWarningLimit: 2000,
		rollupOptions: {
			input: {
				index: resolve(__dirname, 'index.html'),
				preview: resolve(__dirname, 'preview.html'),
			},
		},
	},
});
