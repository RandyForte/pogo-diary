// This file is executed before each test file
import 'fake-indexeddb/auto' // IndexedDB for jsdom
import { afterEach } from 'vitest'
import { cleanup } from '@testing-library/react'

// Testing Library only auto-unmounts between tests when vitest globals are enabled; do it explicitly
afterEach(() => cleanup())
