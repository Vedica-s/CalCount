# CalCount

An AI-powered calorie tracking application that analyzes food consumption patterns, estimates nutritional intake, and provides personalized dietary recommendations — built as a full-stack solo project spanning computer vision, backend, and LLM-driven recommendations.

## 🚀 Project Overview

CalCount recognizes food from photos and turns that into actionable nutrition tracking. A custom-trained computer vision model identifies the dish (with a focus on Indian vegetarian cuisine, an underrepresented category in most food-recognition datasets), the backend maps it to nutritional data, and an LLM layer generates personalized dietary recommendations based on the user's consumption patterns over time. The whole experience is delivered as a Progressive Web App (PWA), so it installs and runs like a native app without an app-store distribution step.

## 🧩 Architecture

The repo is organized into three components:

| Component | Role |
|---|---|
| **`Food_Detection_App`** | Computer vision module — food image classification using a fine-tuned **MobileNetV2** model, trained on a custom Indian vegetarian food dataset |
| **`CalCount_Backend`** | Backend service — handles requests from the PWA, routes images to the detection model, maps predictions to nutritional data, and calls the LLM layer for recommendations |
| **`CalCountPWA`** | Progressive Web App frontend — user-facing interface for logging meals, viewing photos, and tracking intake over time |

**Recommendation engine:** Dietary recommendations are generated using **Ollama running LLaMA 3** locally, taking in a user's logged consumption history and producing personalized suggestions rather than generic nutrition advice.

## 🔄 How It Works

1. User captures/uploads a food photo in the PWA
2. Image is sent to the backend, which forwards it to the Food Detection App
3. MobileNetV2 classifies the food item
4. Backend maps the classification to nutritional data (calories, macros)
5. Consumption is logged and patterns are tracked over time
6. Ollama/LLaMA 3 analyzes intake history and generates personalized dietary recommendations
7. PWA displays tracked intake, trends, and recommendations to the user

## 📋 Requirements

- Python 3.8+
- Node.js (for the PWA build/dev tooling)
- [Ollama](https://ollama.com/) installed locally, with the LLaMA 3 model pulled
- Dependencies for the CV model (see `Food_Detection_App/requirements.txt`)
- Dependencies for the backend (see `CalCount_Backend/requirements.txt`)

## 🔧 Installation

```bash
# Clone the repository
git clone https://github.com/Vedica-s/CalCount.git
cd CalCount

# Set up the food detection model
cd Food_Detection_App
pip install -r requirements.txt
cd ..

# Set up the backend
cd CalCount_Backend
pip install -r requirements.txt
cd ..

# Set up the PWA
cd CalCountPWA
npm install
cd ..

# Pull the LLM used for recommendations
ollama pull llama3
```

## 🚀 How to Run

**Windows (quick start):**

```bash
run_calcount.bat
```

**Manual start (all platforms):**

```bash
# 1. Start Ollama (if not already running)
ollama serve

# 2. Start the backend
cd CalCount_Backend
python app.py

# 3. Start the PWA
cd CalCountPWA
npm start
```

## 📄 Project Report

A formal writeup of the project's methodology, dataset, and results is available in [`Journable_IEEE_Report.tex`](./Journable_IEEE_Report.tex), written in IEEE conference paper format.

## 🎯 Key Highlights

- Full-stack solo build — computer vision, backend, and frontend all designed and implemented independently
- Custom-curated Indian vegetarian food dataset, addressing a gap in most public food-recognition datasets (which skew heavily Western)
- On-device/local LLM inference via Ollama, avoiding reliance on external API calls for the recommendation layer
- PWA delivery for cross-platform access without app-store distribution

## 🎯 Future Enhancements

- [ ] Expand food dataset to cover more regional cuisines
- [ ] Barcode/packaged-food scanning
- [ ] Offline-first support for the PWA
- [ ] Weekly/monthly trend visualizations
- [ ] Export tracking history (CSV/PDF)

