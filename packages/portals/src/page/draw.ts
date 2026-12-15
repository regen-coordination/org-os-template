/** A portal's page and a board's page, drawn to HTML by the engine's own React (line d, step 4). Whoever builds or shows a
 *  page calls these and never draws an engine component itself: a component drawn by another install's react-dom would
 *  meet two Reacts, and its hooks would fail. One React per drawn page. */
import { createElement, type ComponentProps } from 'react'
import { renderToString } from 'react-dom/server'
import type { WallModel } from '../model.ts'
import { BoardPage, WallPage } from './WallPage.tsx'

export const drawWall = (model: WallModel): string => renderToString(createElement(WallPage, { model }))

export const drawBoard = (props: ComponentProps<typeof BoardPage>): string => renderToString(createElement(BoardPage, props))
