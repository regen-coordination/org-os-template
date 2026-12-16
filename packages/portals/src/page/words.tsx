/** @jsxRuntime automatic */
/** @jsxImportSource react */
import { createContext, createElement, Fragment, useContext, type ReactNode } from 'react'
import { WORDS, type Words } from '../words.ts'

/** The page's words (words.ts): its file's language, English where it names none. A provider draws no markup. */
export const WordsOf = createContext<Words>(WORDS.en)
export const useWords = (): Words => useContext(WordsOf)
/** A sentence's pieces, drawn as the page drew them before they were one sentence: no text piece more or less. */
export const said = (pieces: (ReactNode | false | undefined)[]) => createElement(Fragment, null, ...pieces)
