// Save generated text as a file (backups, calendar reminders): object URL + a temporary <a download>.
export const downloadFile = (text: string, fileName: string, type: string) => {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
