import os
import io
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pdf2image import convert_from_bytes
import google.generativeai as genai
import json

app = FastAPI()

# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # Allow all for dev
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure Gemini
api_key = os.environ.get("GEMINI_API_KEY")
if not api_key:
    print("Warning: GEMINI_API_KEY not set")
else:
    genai.configure(api_key=api_key)

@app.post("/analyze")
async def analyze_floor_plan(file: UploadFile = File(...)):
    if not api_key:
        raise HTTPException(status_code=500, detail="Server misconfigured: GEMINI_API_KEY missing")

    try:
        contents = await file.read()
        
        # Convert PDF to image
        try:
            images = convert_from_bytes(contents)
            if not images:
                raise ValueError("No images converted from PDF")
            image = images[0]
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Error processing PDF: {str(e)}")

        # Send to Gemini
        model = genai.GenerativeModel('gemini-3-flash-preview')
        
        prompt = """
        Analyze this floor plan image. 
        1. Identify any dimension labels (e.g., "3.5m", "12'6\"", "3500").
        2. Identify the wall or line segment corresponding to that dimension.
        3. Estimate the scale of the drawing (pixels per meter) if possible.
        4. Return the result as a JSON object with keys: 
           - "dimensions": list of {label, estimated_length_pixels}
           - "inferred_scale": number (pixels per meter) or null if not determinable.
           - "notes": string (any observations about the drawing quality or scale consistency)
        """

        response = model.generate_content([prompt, image])
        
        # Parse JSON from response
        text = response.text
        # Clean up markdown code blocks if present
        if text.startswith("```json"):
            text = text[7:]
        if text.endswith("```"):
            text = text[:-3]
        
        try:
            result = json.loads(text.strip())
            return result
        except json.JSONDecodeError:
            return {"error": "Failed to parse LLM response", "raw_response": text}

    except Exception as e:
        print(f"Error: {e}")
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
