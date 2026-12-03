import React, { useState, useRef } from 'react'
import { createWorker } from 'tesseract.js'

function App() {
  const [selectedImage, setSelectedImage] = useState<string | null>(null)
  const [ocrText, setOcrText] = useState<string>('')
  const [isProcessing, setIsProcessing] = useState<boolean>(false)
  const [error, setError] = useState<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) {
      const reader = new FileReader()
      reader.onload = (e) => {
        setSelectedImage(e.target?.result as string)
        setOcrText('')
        setError(null)
      }
      reader.readAsDataURL(file)
    }
  }

  const handleButtonClick = () => {
    fileInputRef.current?.click()
  }

  const processOCR = async () => {
    if (!selectedImage) return;

    setIsProcessing(true);
    setError(null);

    try {
      // Create a worker for Tesseract.js
      const worker = await createWorker('eng', 1, {
        logger: (m) => console.log(m)
      });

      // Process the image with OCR
      const result = await worker.recognize(selectedImage);

      // Set the OCR text to display
      setOcrText(result.data.text);

      // Clean up the worker
      await worker.terminate();
    } catch (err) {
      console.error('OCR processing error:', err);
      setError('Failed to process image with OCR. Please try another image.');
      setOcrText('');
    } finally {
      setIsProcessing(false);
    }
  }

  return (
    <div className="app">
      <h1>PoGo Diary</h1>
      <p>Local-only web app for tracking Pokémon GO stats</p>

      <div>
        <button onClick={handleButtonClick}>Select Pokémon GO Screenshot</button>
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          accept="image/*"
          style={{ display: 'none' }}
        />
      </div>

      {selectedImage && (
        <div>
          <h2>Selected Screenshot</h2>
          <img
            src={selectedImage}
            alt="Selected Pokémon GO screenshot"
            style={{ maxWidth: '100%', height: 'auto' }}
          />

          <div style={{ marginTop: '20px' }}>
            <button onClick={processOCR} disabled={isProcessing}>
              {isProcessing ? 'Processing OCR...' : 'Run OCR'}
            </button>

            {error && (
              <div style={{
                marginTop: '10px',
                color: 'red',
                padding: '10px',
                backgroundColor: '#ffe6e6',
                borderRadius: '4px'
              }}>
                {error}
              </div>
            )}

            {ocrText && (
              <div style={{ marginTop: '20px' }}>
                <h3>OCR Output</h3>
                <pre style={{
                  backgroundColor: '#f5f5f5',
                  padding: '10px',
                  borderRadius: '4px',
                  whiteSpace: 'pre-wrap'
                }}>
                  {ocrText}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export default App