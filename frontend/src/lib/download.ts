function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

/** Neutralise spreadsheet formulas so exported names and titles cannot run as code. */
function safeCell(value: string): string {
  return /^[=+\-@]/.test(value) ? `'${value}` : value
}

export function downloadCsv(filename: string, rows: string[][]) {
  const body = rows
    .map((row) => row.map((cell) => `"${safeCell(String(cell)).replaceAll('"', '""')}"`).join(','))
    .join('\r\n')
  triggerDownload(new Blob([`\uFEFF${body}`], { type: 'text/csv;charset=utf-8' }), filename)
}

export async function downloadPdf(filename: string, title: string, head: string[], body: string[][]) {
  // Loaded on demand so the PDF library is not part of the initial bundle.
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')])
  const document = new jsPDF()
  document.setFontSize(16)
  document.text(title, 14, 16)
  autoTable(document, { startY: 24, head: [head], body })
  document.save(filename)
}
