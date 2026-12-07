import { initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'

// No credential passed: the Admin SDK uses your gcloud login (ADC)
initializeApp({ projectId: 'vigila-d6c82' })

const uid = process.argv[2]
if (!uid) {
  console.error('Usage: node scripts/setAdmin.mjs <uid>')
  process.exit(1)
}

try {
  // Note: this REPLACES all of the user's custom claims
  await getAuth().setCustomUserClaims(uid, { admin: true })

  const user = await getAuth().getUser(uid)
  console.log(`Claims for ${user.email}:`, user.customClaims)
} catch (err) {
  console.error('Failed to set claim:', err.message)
  process.exitCode = 1
}