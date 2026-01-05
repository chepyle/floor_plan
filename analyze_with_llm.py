import os
from google import genai
from pdf2image import convert_from_path
import PIL.Image

# Configure Gemini
client = genai.Client(api_key=os.environ["GEMINI_API_KEY"])

def analyze_floor_plan(pdf_path):
    print(f"Converting {pdf_path} to image...")
    try:
        images = convert_from_path(pdf_path)
    except Exception as e:
        print(f"Error converting PDF: {e}")
        return

    if not images:
        print("No images converted.")
        return

    # Use the first page
    image = images[0]
    
    # Save temporarily to verify
    image.save("temp_floor_plan.jpg")
    print("Saved temp_floor_plan.jpg")

    print("Listing available models...")
    for m in client.models.list():
        print(m.name)

    print("Sending to Gemini...")
    
    prompt = """
    Analyze this floor plan image. 
    1. Identify any dimension labels (e.g., "3.5m", "12'6\"", "3500").
    2. Identify the wall or line segment corresponding to that dimension.
    3. Estimate the scale of the drawing (pixels per meter) if possible, or just list the reference dimensions found.
    4. Return the result as a JSON object with keys: "dimensions" (list of {label, estimated_length_pixels}), "inferred_scale" (number or null).
    """

    response = client.models.generate_content(
        model='gemini-2.0-flash',
        contents=[prompt, image]
    )
    print("\n--- LLM Response ---")
    print(response.text)

if __name__ == "__main__":
    analyze_floor_plan("FP .pdf")
