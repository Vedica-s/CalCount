import os
import sys
import json
from fastapi import FastAPI, UploadFile, File, HTTPException, Depends, Header
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import google.generativeai as genai
from sqlalchemy.orm import Session
from database import get_db, User, DailyLog, hash_pin, verify_pin

sys.path.append(os.path.abspath("../Food_Detection_App"))
try:
    from inference import FoodDetector
    detector = FoodDetector()
    print("Deep Learning Model Linked")
except Exception as e:
    print(f"Warning: Could not load DL model. Proceeding with fallback. Error: {e}")
    detector = None

app = FastAPI(title="CalCount Backend AI")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

GEMINI_API_KEY = os.environ.get("GEMINI_API_KEY", "")
if GEMINI_API_KEY:
    genai.configure(api_key=GEMINI_API_KEY)

# ── COMPREHENSIVE MOCK FOOD DATABASE ──────────────────────────────────────────
# Covers common Indian + international dishes with realistic calorie data.
# Keys are lowercase keywords; first match wins.
FOOD_DB = {
    # Indian breads
    "roti":          {"food": "Roti (Wheat)",        "calories": 120,  "unit": "1 piece"},
    "chapati":       {"food": "Chapati",              "calories": 120,  "unit": "1 piece"},
    "paratha":       {"food": "Paratha (Plain)",      "calories": 260,  "unit": "1 piece"},
    "naan":          {"food": "Naan Bread",           "calories": 260,  "unit": "1 piece"},
    "puri":          {"food": "Puri",                 "calories": 130,  "unit": "1 piece"},
    "poori":         {"food": "Puri",                 "calories": 130,  "unit": "1 piece"},
    "bhatura":       {"food": "Bhatura",              "calories": 300,  "unit": "1 piece"},
    "thepla":        {"food": "Thepla",               "calories": 140,  "unit": "1 piece"},

    # Indian rice
    "rice":          {"food": "Steamed Rice",         "calories": 200,  "unit": "1 cup"},
    "biryani":       {"food": "Veg Biryani",          "calories": 320,  "unit": "1 plate"},
    "pulao":         {"food": "Vegetable Pulao",      "calories": 280,  "unit": "1 plate"},
    "khichdi":       {"food": "Khichdi",              "calories": 230,  "unit": "1 bowl"},
    "fried rice":    {"food": "Fried Rice",           "calories": 350,  "unit": "1 plate"},

    # Indian curries / dal
    "dal":           {"food": "Dal (Lentil Soup)",    "calories": 190,  "unit": "1 bowl"},
    "dal makhani":   {"food": "Dal Makhani",          "calories": 310,  "unit": "1 bowl"},
    "rajma":         {"food": "Rajma Curry",          "calories": 280,  "unit": "1 bowl"},
    "chole":         {"food": "Chole (Chickpea)",     "calories": 290,  "unit": "1 bowl"},
    "chhole":        {"food": "Chole (Chickpea)",     "calories": 290,  "unit": "1 bowl"},
    "sambar":        {"food": "Sambar",               "calories": 130,  "unit": "1 bowl"},
    "palak paneer":  {"food": "Palak Paneer",         "calories": 280,  "unit": "1 bowl"},
    "paneer":        {"food": "Paneer Butter Masala", "calories": 320,  "unit": "1 bowl"},
    "aloo":          {"food": "Aloo Sabzi",           "calories": 200,  "unit": "1 bowl"},
    "malai kofta":   {"food": "Malai Kofta",          "calories": 380,  "unit": "1 bowl"},
    "korma":         {"food": "Veg Korma",            "calories": 310,  "unit": "1 bowl"},
    "kadhi":         {"food": "Kadhi",                "calories": 180,  "unit": "1 bowl"},
    "chicken curry": {"food": "Chicken Curry",        "calories": 350,  "unit": "1 bowl"},
    "butter chicken":{"food": "Butter Chicken",       "calories": 400,  "unit": "1 bowl"},
    "fish curry":    {"food": "Fish Curry",           "calories": 280,  "unit": "1 bowl"},

    # South Indian
    "dosa":          {"food": "Masala Dosa",          "calories": 250,  "unit": "1 piece"},
    "masala dosa":   {"food": "Masala Dosa",          "calories": 250,  "unit": "1 piece"},
    "idli":          {"food": "Idli",                 "calories": 80,   "unit": "1 piece"},
    "vada":          {"food": "Medu Vada",            "calories": 130,  "unit": "1 piece"},
    "uttapam":       {"food": "Uttapam",              "calories": 220,  "unit": "1 piece"},
    "upma":          {"food": "Upma",                 "calories": 180,  "unit": "1 cup"},
    "pongal":        {"food": "Ven Pongal",           "calories": 240,  "unit": "1 bowl"},

    # Snacks
    "samosa":        {"food": "Samosa",               "calories": 250,  "unit": "2 pieces"},
    "pakora":        {"food": "Pakora (Mixed)",       "calories": 200,  "unit": "6 pieces"},
    "bhel puri":     {"food": "Bhel Puri",            "calories": 180,  "unit": "1 serving"},
    "pani puri":     {"food": "Pani Puri",            "calories": 200,  "unit": "6 pieces"},
    "vada pav":      {"food": "Vada Pav",             "calories": 290,  "unit": "1 piece"},
    "kachori":       {"food": "Kachori",              "calories": 240,  "unit": "1 piece"},
    "poha":          {"food": "Poha",                 "calories": 195,  "unit": "1 bowl"},
    "chivda":        {"food": "Chivda (Namkeen)",     "calories": 150,  "unit": "1 handful"},
    "chakli":        {"food": "Chakli",               "calories": 100,  "unit": "3 pieces"},

    # Breakfast / cereals
    "poha":          {"food": "Poha",                 "calories": 195,  "unit": "1 bowl"},
    "oats":          {"food": "Oats (Plain)",         "calories": 155,  "unit": "1 bowl"},
    "cornflakes":    {"food": "Corn Flakes",          "calories": 130,  "unit": "1 bowl"},
    "muesli":        {"food": "Muesli",               "calories": 200,  "unit": "1 bowl"},
    "bread":         {"food": "White Bread",          "calories": 80,   "unit": "1 slice"},
    "toast":         {"food": "Whole Wheat Toast",    "calories": 75,   "unit": "1 slice"},
    "sandwich":      {"food": "Veg Sandwich",         "calories": 280,  "unit": "1 sandwich"},
    "egg":           {"food": "Boiled Egg",           "calories": 78,   "unit": "1 egg"},
    "omelette":      {"food": "Egg Omelette (2-egg)", "calories": 190,  "unit": "1 serving"},
    "pancake":       {"food": "Pancakes",             "calories": 360,  "unit": "3 pieces"},

    # Dairy
    "milk":          {"food": "Full-Fat Milk",        "calories": 120,  "unit": "1 glass (200ml)"},
    "curd":          {"food": "Plain Curd (Dahi)",    "calories": 100,  "unit": "1 cup"},
    "yogurt":        {"food": "Yogurt (Plain)",       "calories": 100,  "unit": "1 cup"},
    "lassi":         {"food": "Sweet Lassi",          "calories": 180,  "unit": "1 glass"},
    "chaas":         {"food": "Chaas (Buttermilk)",   "calories": 50,   "unit": "1 glass"},
    "buttermilk":    {"food": "Chaas (Buttermilk)",   "calories": 50,   "unit": "1 glass"},
    "cheese":        {"food": "Cheese Slice",         "calories": 100,  "unit": "1 slice"},
    "paneer raw":    {"food": "Paneer (Raw)",         "calories": 265,  "unit": "100g"},

    # Fruits
    "apple":         {"food": "Apple",                "calories": 95,   "unit": "1 medium"},
    "banana":        {"food": "Banana",               "calories": 105,  "unit": "1 medium"},
    "mango":         {"food": "Mango",                "calories": 100,  "unit": "1 cup sliced"},
    "orange":        {"food": "Orange",               "calories": 62,   "unit": "1 medium"},
    "grapes":        {"food": "Grapes",               "calories": 90,   "unit": "1 cup"},
    "papaya":        {"food": "Papaya",               "calories": 55,   "unit": "1 cup"},
    "watermelon":    {"food": "Watermelon",           "calories": 46,   "unit": "1 cup"},

    # Sweets & desserts
    "gulab jamun":   {"food": "Gulab Jamun",          "calories": 175,  "unit": "2 pieces"},
    "jalebi":        {"food": "Jalebi",               "calories": 380,  "unit": "100g"},
    "halwa":         {"food": "Gajar Halwa",          "calories": 320,  "unit": "100g"},
    "kheer":         {"food": "Rice Kheer",           "calories": 260,  "unit": "1 bowl"},
    "rasgulla":      {"food": "Rasgulla",             "calories": 100,  "unit": "2 pieces"},
    "mithai":        {"food": "Indian Sweet (Mithai)","calories": 160,  "unit": "1 piece"},
    "chocolate":     {"food": "Milk Chocolate",       "calories": 230,  "unit": "1 bar (40g)"},
    "cake":          {"food": "Cake",                 "calories": 370,  "unit": "1 slice"},
    "cookie":        {"food": "Cookies",              "calories": 130,  "unit": "2 pieces"},
    "ice cream":     {"food": "Ice Cream",            "calories": 200,  "unit": "1 scoop"},

    # Beverages
    "chai":          {"food": "Masala Chai (with milk)", "calories": 60, "unit": "1 cup"},
    "tea":           {"food": "Masala Tea",           "calories": 60,   "unit": "1 cup"},
    "coffee":        {"food": "Latte",                "calories": 120,  "unit": "1 cup"},
    "juice":         {"food": "Fresh Fruit Juice",    "calories": 120,  "unit": "1 glass"},
    "cold drink":    {"food": "Soft Drink (Cola)",    "calories": 140,  "unit": "1 can (330ml)"},
    "soda":          {"food": "Soda",                 "calories": 140,  "unit": "1 can"},
    "coconut water": {"food": "Coconut Water",        "calories": 45,   "unit": "1 glass"},

    # Fast food
    "pizza":         {"food": "Pizza",                "calories": 285,  "unit": "1 slice"},
    "burger":        {"food": "Veg Burger",           "calories": 350,  "unit": "1 burger"},
    "french fries":  {"food": "French Fries",         "calories": 365,  "unit": "1 medium serving"},
    "fries":         {"food": "French Fries",         "calories": 365,  "unit": "1 medium serving"},
    "pasta":         {"food": "Pasta (Tomato Sauce)", "calories": 350,  "unit": "1 plate"},
    "noodles":       {"food": "Noodles",              "calories": 340,  "unit": "1 plate"},
    "maggi":         {"food": "Maggi Noodles",        "calories": 350,  "unit": "1 packet"},
    "momos":         {"food": "Momos (Steamed)",      "calories": 250,  "unit": "8 pieces"},

    # Proteins / meat
    "chicken":       {"food": "Grilled Chicken",      "calories": 230,  "unit": "100g"},
    "fish":          {"food": "Grilled Fish",         "calories": 180,  "unit": "100g"},
    "mutton":        {"food": "Mutton Curry",         "calories": 370,  "unit": "1 bowl"},
    "egg white":     {"food": "Egg White",            "calories": 17,   "unit": "1 egg"},

    # Nuts & seeds
    "almonds":       {"food": "Almonds",              "calories": 160,  "unit": "1 handful (28g)"},
    "cashew":        {"food": "Cashews",              "calories": 197,  "unit": "1 handful (28g)"},
    "peanuts":       {"food": "Peanuts",              "calories": 170,  "unit": "1 handful"},
    "walnuts":       {"food": "Walnuts",              "calories": 185,  "unit": "1 handful (28g)"},
}

def mock_nlp_lookup(text: str):
    """Match text against FOOD_DB by scanning for keyword presence."""
    text_lower = text.lower()

    # Try multi-word keys first (longer matches are more specific)
    for key in sorted(FOOD_DB.keys(), key=len, reverse=True):
        if key in text_lower:
            entry = FOOD_DB[key].copy()
            # Detect quantity multipliers like "2 bowls", "3 pieces"
            import re
            qty_match = re.search(r'\b(\d+)\s*(bowl|plate|piece|slice|cup|glass|egg|roti|chapati|idli|vada|puri|poori)\b', text_lower)
            if qty_match:
                qty = int(qty_match.group(1))
                if qty > 1:
                    entry["calories"] = entry["calories"] * qty
                    entry["unit"] = f"{qty}x {entry['unit'].split(' ', 1)[-1]}"
            return entry

    # Generic fallback if nothing matched
    return {"food": "Mixed Meal", "calories": 300, "unit": "1 serving"}


@app.get("/")
def read_root():
    return {"status": "ok", "message": "CalCount Integration API is running!"}


# ── COMPUTER VISION ENDPOINT ──────────────────────────────────────────────────
mock_classes = ["palak_paneer", "dal_makhani", "chole_bhature", "apple_pie", "samosa", "masala_dosa", "pizza"]

@app.post("/api/detect-food")
async def detect_food(image: UploadFile = File(...)):
    temp_file = f"temp_{image.filename}"
    with open(temp_file, "wb") as buffer:
        buffer.write(await image.read())

    # Try Gemini Vision First if API key is set
    if GEMINI_API_KEY:
        try:
            import PIL.Image
            img = PIL.Image.open(temp_file)
            model = genai.GenerativeModel("gemini-1.5-flash")
            prompt = "Analyze this image and identify the main food item. Estimate its calories and a standard unit/portion size. Respond ONLY with valid JSON like this: {\"food\": \"Food Name\", \"calories\": 300, \"unit\": \"1 bowl\"}. Be specific."
            response = model.generate_content([prompt, img])
            cleaned = response.text.replace("```json", "").replace("```", "").strip()
            data = json.loads(cleaned)
            os.remove(temp_file)
            return data
        except Exception as e:
            print(f"Gemini Vision Error: {e}")
            pass

    if detector:
        result = detector.analyze_food_image(temp_file, mock_classes)
        os.remove(temp_file)
        if "error" in result:
            raise HTTPException(status_code=500, detail=result["error"])
        return {
            "food": result["predicted_class"].replace("_", " ").title(),
            "calories": result["estimated_calories"],
            "unit": result["portion_size"]
        }
    else:
        os.remove(temp_file)
        return {"food": "Palak Paneer (Mock)", "calories": 280, "unit": "Medium Bowl"}


# ── NLP ENDPOINT ──────────────────────────────────────────────────────────────
class NLPRequest(BaseModel):
    text: str

@app.post("/api/nlp-log")
async def nlp_log(request: NLPRequest):
    if not GEMINI_API_KEY:
        # Use expanded mock database
        result = mock_nlp_lookup(request.text)
        return result

    # Live Gemini AI Call
    prompt = f"""
    You are an expert nutrition AI. Extract ALL food items and estimate total calories from this user text: 
    "{request.text}".
    Respond ONLY with valid JSON like this: {{"food": "Food Name", "calories": 300, "unit": "1 bowl"}}.
    Be specific. If multiple items, list the main item and sum total calories. Do not include backticks or other text.
    """
    try:
        model = genai.GenerativeModel("gemini-1.5-flash")
        response = model.generate_content(prompt)
        cleaned = response.text.replace("```json", "").replace("```", "").strip()
        data = json.loads(cleaned)
        return data
    except Exception as e:
        # Fallback to mock if Gemini fails
        return mock_nlp_lookup(request.text)

# ── USER ACCOUNTS & CLOUD SYNC ────────────────────────────────────────────────
class AuthRequest(BaseModel):
    username: str
    pin: str

@app.post("/api/auth")
def authenticate(request: AuthRequest, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.username == request.username.lower()).first()
    if not user:
        # Register new user
        user = User(username=request.username.lower(), pin_hash=hash_pin(request.pin), profile={})
        db.add(user)
        db.commit()
        db.refresh(user)
    else:
        # Login
        if not verify_pin(request.pin, user.pin_hash):
            raise HTTPException(status_code=401, detail="Invalid 4-digit PIN")
    return {"token": str(user.id), "profile": user.profile}

@app.post("/api/sync/profile")
def sync_profile_post(profile: dict, token: str = Header(None), db: Session = Depends(get_db)):
    if not token: raise HTTPException(status_code=401, detail="Unauthorized")
    user = db.query(User).filter(User.id == int(token)).first()
    if not user: raise HTTPException(status_code=401, detail="User not found")
    user.profile = profile
    db.commit()
    return {"status": "ok"}

@app.get("/api/sync/profile")
def sync_profile_get(token: str = Header(None), db: Session = Depends(get_db)):
    if not token: raise HTTPException(status_code=401, detail="Unauthorized")
    user = db.query(User).filter(User.id == int(token)).first()
    if not user: raise HTTPException(status_code=401, detail="User not found")
    return user.profile

@app.post("/api/sync/log/{date_key}")
def sync_log_post(date_key: str, log_data: dict, token: str = Header(None), db: Session = Depends(get_db)):
    if not token: raise HTTPException(status_code=401, detail="Unauthorized")
    log = db.query(DailyLog).filter(DailyLog.user_id == int(token), DailyLog.date_key == date_key).first()
    if log:
        log.log_data = log_data
    else:
        log = DailyLog(user_id=int(token), date_key=date_key, log_data=log_data)
        db.add(log)
    db.commit()
    return {"status": "ok"}

@app.get("/api/sync/log/{date_key}")
def sync_log_get(date_key: str, token: str = Header(None), db: Session = Depends(get_db)):
    if not token: raise HTTPException(status_code=401, detail="Unauthorized")
    log = db.query(DailyLog).filter(DailyLog.user_id == int(token), DailyLog.date_key == date_key).first()
    return log.log_data if log else None
