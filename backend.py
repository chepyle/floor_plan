import os
import io
from fastapi import FastAPI, UploadFile, File, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pdf2image import convert_from_bytes
from google import genai
from PIL import Image
import json

app = FastAPI()

# Enable CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # For development, allow all. In production, be more specific.
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Configure Gemini
api_key = os.environ.get("GEMINI_API_KEY")
if not api_key:
    print("Warning: GEMINI_API_KEY not found in environment variables.")
    client = None
else:
    client = genai.Client(api_key=api_key)

@app.post("/analyze")
async def analyze_floor_plan(file: UploadFile = File(...)):
    if not client:
        raise HTTPException(status_code=500, detail="GEMINI_API_KEY not configured on server.")

    try:
        contents = await file.read()
        
        # Convert PDF to image (first page only)
        try:
            images = convert_from_bytes(contents)
            if not images:
                raise HTTPException(status_code=400, detail="Could not convert PDF to image.")
            image = images[0]
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Error processing PDF: {str(e)}")

        # Prepare prompt for Gemini
        
        prompt = """
        Analyze this floor plan image.
        1. Identify any dimension labels (e.g., "3.5m", "12'6\"", "3500", "3.5").
        2. Identify the wall or line segment corresponding to that dimension.
        3. Estimate the scale of the drawing (pixels per meter).
           - To do this, find a dimension label, estimate the length of the corresponding line in the image (in pixels), and calculate pixels/meter.
           - Do this for a few different dimensions if possible and take an average or median.
           - If the dimension is in feet/inches, convert to meters first (1 ft = 0.3048 m).
           - If the dimension is a plain number like "3500", assume millimeters if > 100, or meters if < 20.
        4. Return the result as a JSON object. Do NOT use markdown formatting. Just the raw JSON string.
        
        The JSON structure should be:
        {
            "dimensions": [
                {"label": "string", "value_meters": number, "pixels": number, "calculated_scale": number}
            ],
            "inferred_scale": number (the final best estimate for pixels per meter),
            "notes": "string (any observations or warnings)"
        }
        """

        response = client.models.generate_content(
            model='gemini-2.0-flash',
            contents=[prompt, image]
        )
        
        # Clean up response text to ensure it's valid JSON
        text = response.text
        if text.startswith("```json"):
            text = text[7:]
        if text.endswith("```"):
            text = text[:-3]
        text = text.strip()
        
        try:
            result = json.loads(text)
            return result
        except json.JSONDecodeError:
            print(f"Failed to parse JSON: {text}")
            raise HTTPException(status_code=500, detail="Failed to parse AI response.")

    except Exception as e:
        print(f"Error in analyze endpoint: {e}")
        raise HTTPException(status_code=500, detail=str(e))

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000)
