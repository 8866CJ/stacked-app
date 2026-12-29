/** The script pasted into Scriptable once. It fetches public/widget.js, keeps a copy for offline, and runs it. Holds no key. */
export const widgetScript = (origin: string) => `// Stacked widgets. Paste once: this loads the newest version by itself.
const origin = ${JSON.stringify(origin)}
const fm = FileManager.local()
const path = fm.joinPath(fm.documentsDirectory(), 'stacked-widget.js')
try {
  const req = new Request(origin + '/widget.js')
  req.timeoutInterval = 10
  const code = await req.loadString()
  if (req.response.statusCode === 200 && code.startsWith('// Stacked widgets')) fm.writeString(path, code)
} catch (e) {
  // offline: use the saved copy
}
if (!fm.fileExists(path)) throw new Error('Stacked needs internet the first time. Try again when you are online.')
await importModule(path).run(origin)
`
