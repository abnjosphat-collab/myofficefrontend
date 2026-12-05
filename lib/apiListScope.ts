'use client';

import { createContext } from 'react';

/** Only an authenticated, fully scoped application session may share list results. */
export const ApiListScope = createContext<string | null>(null);
