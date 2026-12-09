import { expect, test as setup } from '@playwright/test'
import { OWNER_PASSWORD, OWNER_STATE, open } from './helpers'

setup('sign in as the owner', async ({ page }) => {
  await open(page, '/login')
  await page.getByLabel('password').fill('not the password')
  await page.getByRole('button', { name: 'sign in' }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'wrong password, try again' })).toBeVisible()

  await page.getByLabel('password').fill(OWNER_PASSWORD)
  await page.getByRole('button', { name: 'sign in' }).click()
  await expect(page).toHaveURL('/')
  await expect(page.getByRole('button', { name: 'sign out' })).toBeVisible()
  await page.context().storageState({ path: OWNER_STATE })
})
