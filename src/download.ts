// Save generated content as a file (backups, calendar reminders, the year card): object URL + a temporary <a download>.
export const downloadBlob = (blob: Blob, fileName: string) => {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}

export const downloadFile = (text: string, fileName: string, type: string) => downloadBlob(new Blob([text], { type }), fileName)
