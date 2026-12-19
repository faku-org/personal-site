import { useLayoutEffect } from 'react'
import { Outlet, Route, Routes, useLocation } from 'react-router-dom'
import BlogIndex from './blog/BlogIndex'
import BlogPost from './blog/BlogPost'
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE } from './seo/site'
import { useHead } from './seo/useHead'
import SceneStage from './space/SceneStage'
import SpaceShell from './space/SpaceShell'
import TimelinePage from './timeline/TimelinePage'
import WikiPage from './wiki/WikiPage'
import BackToTop from './ui/BackToTop'
import Starfield from './ui/Starfield'
import TopBar from './ui/TopBar'
import TopVeil from './ui/TopVeil'

function HomeHead() {
  useHead({ title: DEFAULT_TITLE, description: DEFAULT_DESCRIPTION, path: '/' })
  return null
}

/**
 * The reading pages (timeline, blog): the same language as the map, over a calm, still starfield
 * instead of the live scene (no WebGPU behind long text).
 */
function PageLayout() {
  const { pathname } = useLocation()
  return (
    <div className="page">
      <Starfield />
      <TopVeil />
      <TopBar place={pathname.startsWith('/blog') ? 'blog' : 'timeline'} />
      <main className="page__main">
        <Outlet />
      </main>
      <BackToTop />
    </div>
  )
}

function App() {
  // The scene stays mounted on every route; it only renders on the space routes.
  const { pathname } = useLocation()
  // First committed render: lifts the inline boot cover and shows the app (no unstyled flash).
  useLayoutEffect(() => {
    document.documentElement.classList.add('app-ready')
  }, [])

  return (
    <>
      <SceneStage active={pathname === '/'} />
      <Routes>
        <Route
          path="/"
          element={
            <>
              <HomeHead />
              <SpaceShell />
            </>
          }
        />
        <Route path="/wiki" element={<WikiPage />} />
        <Route path="/wiki/:body" element={<WikiPage />} />
        <Route element={<PageLayout />}>
          <Route path="/timeline" element={<TimelinePage />} />
          <Route path="/blog" element={<BlogIndex />} />
          <Route path="/blog/:slug" element={<BlogPost />} />
        </Route>
      </Routes>
    </>
  )
}

export default App
