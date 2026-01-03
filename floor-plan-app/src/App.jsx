import { useState } from 'react'
import './App.css'
import PDFViewer from './components/PDFViewer'

function App() {
  return (
    <div className="app-container">
      <h1>Floor Plan Interface</h1>
      <div className="main-content">
        <PDFViewer file="/floor_plan.pdf" />
      </div>
    </div>
  )
}

export default App
