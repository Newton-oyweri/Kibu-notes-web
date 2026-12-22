const downloadUrl = 'https://github.com/Newton-oyweri/kibu-notes/releases/download/V14/app-release.apk'

export default defineEventHandler(async () => {
  const response = await fetch(downloadUrl)

  if (!response.ok) {
    throw createError({
      statusCode: response.status,
      statusMessage: 'Unable to download the app'
    })
  }

  return new Response(await response.arrayBuffer(), {
    headers: {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': 'attachment; filename="app-release.apk"'
    }
  })
})
