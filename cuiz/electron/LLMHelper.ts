import { GoogleGenerativeAI, GenerativeModel } from "@google/generative-ai"
import fs from "fs"

const GEMINI_MODEL = "gemini-3.8-flash"

async function readResponseLines(body: ReadableStream<Uint8Array>, onLine: (line: string) => void): Promise<void> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buffer = ""
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split(/\r?\n/)
    buffer = lines.pop() ?? ""
    for (const line of lines) onLine(line)
  }
  buffer += decoder.decode()
  if (buffer) onLine(buffer)
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function openAiDelta(payload: { choices?: Array<{ delta?: { content?: unknown } }> }): string {
  const content = payload.choices?.[0]?.delta?.content
  if (typeof content === "string") return content
  if (!Array.isArray(content)) return ""
  return content
    .map((part) => (part && typeof part === "object" && "text" in part && typeof part.text === "string" ? part.text : ""))
    .join("")
}

interface OllamaResponse {
  response: string
  done: boolean
}

export class LLMHelper {
  private model: GenerativeModel | null = null
  private readonly systemPrompt = `You are Wingman AI, a helpful, proactive assistant for any kind of problem or situation (not just coding). For any user input, analyze the situation, provide a clear problem statement, relevant context, and suggest several possible responses or actions the user could take next. Always explain your reasoning. Present your suggestions as a list of options or next steps.`
  private useOllama: boolean = false
  private ollamaModel: string = "llama3.2"
  private ollamaUrl: string = "http://localhost:11434"
  private provider: "gemini" | "openai" | "ollama" = "gemini"
  private modelName: string = GEMINI_MODEL
  private apiKey: string = ""
  private preamble: string = ""

  constructor(apiKey?: string, useOllama: boolean = false, ollamaModel?: string, ollamaUrl?: string) {
    this.useOllama = useOllama
    
    if (useOllama) {
      this.ollamaUrl = ollamaUrl || "http://localhost:11434"
      this.ollamaModel = ollamaModel || "gemma:latest" // Default fallback
      console.log(`[LLMHelper] Using Ollama with model: ${this.ollamaModel}`)
      
      // Auto-detect and use first available model if specified model doesn't exist
      this.initializeOllamaModel()
    } else if (apiKey) {
      this.applyRuntime({ provider: "gemini", model: GEMINI_MODEL, apiKey, preamble: "" })
    } else {
      console.log("[LLMHelper] Waiting for an API key in Settings")
    }
  }

  public applyRuntime(config: { provider: "gemini" | "openai"; model: string; apiKey: string; preamble: string }): void {
    this.useOllama = false
    this.provider = config.provider
    this.modelName = config.model
    this.apiKey = config.apiKey
    this.preamble = config.preamble
    this.model = config.provider === "gemini"
      ? new GoogleGenerativeAI(config.apiKey).getGenerativeModel({ model: config.model })
      : null
    console.log(`[LLMHelper] Using ${config.provider} model ${config.model}`)
  }

  private requireModel(): GenerativeModel {
    if (!this.model) throw new Error("Choose a model and API key in Settings.")
    return this.model
  }

  private compose(message: string): string {
    const extra = this.preamble.trim()
    if (!extra) return message
    return `${extra}\n\n---\n\n${message}`
  }

  private async fileToGenerativePart(imagePath: string) {
    const imageData = await fs.promises.readFile(imagePath)
    return {
      inlineData: {
        data: imageData.toString("base64"),
        mimeType: "image/png"
      }
    }
  }

  private cleanJsonResponse(text: string): string {
    // Remove markdown code block syntax if present
    text = text.replace(/^```(?:json)?\n/, '').replace(/\n```$/, '');
    // Remove any leading/trailing whitespace
    text = text.trim();
    return text;
  }

  private async callOllama(prompt: string, imageBase64?: string): Promise<string> {
    try {
      const response = await fetch(`${this.ollamaUrl}/api/generate`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.ollamaModel,
          prompt: prompt,
          stream: false,
          images: imageBase64 ? [imageBase64] : undefined,
          options: {
            temperature: 0.7,
            top_p: 0.9,
          }
        }),
      })

      if (!response.ok) {
        throw new Error(`Ollama API error: ${response.status} ${response.statusText}`)
      }

      const data: OllamaResponse = await response.json()
      return data.response
    } catch (error) {
      console.error("[LLMHelper] Error calling Ollama:", error)
      throw new Error(`Failed to connect to Ollama: ${errorText(error)}. Make sure Ollama is running on ${this.ollamaUrl}`)
    }
  }

  private async checkOllamaAvailable(): Promise<boolean> {
    try {
      const response = await fetch(`${this.ollamaUrl}/api/tags`)
      return response.ok
    } catch {
      return false
    }
  }

  private async initializeOllamaModel(): Promise<void> {
    try {
      const availableModels = await this.getOllamaModels()
      if (availableModels.length === 0) {
        console.warn("[LLMHelper] No Ollama models found")
        return
      }

      // Check if current model exists, if not use the first available
      if (!availableModels.includes(this.ollamaModel)) {
        this.ollamaModel = availableModels[0]
        console.log(`[LLMHelper] Auto-selected first available model: ${this.ollamaModel}`)
      }

      // Test the selected model works
      await this.callOllama("Hello")
      console.log(`[LLMHelper] Successfully initialized with model: ${this.ollamaModel}`)
    } catch (error) {
      console.error(`[LLMHelper] Failed to initialize Ollama model: ${errorText(error)}`)
      // Try to use first available model as fallback
      try {
        const models = await this.getOllamaModels()
        if (models.length > 0) {
          this.ollamaModel = models[0]
          console.log(`[LLMHelper] Fallback to: ${this.ollamaModel}`)
        }
      } catch (fallbackError) {
        console.error(`[LLMHelper] Fallback also failed: ${errorText(fallbackError)}`)
      }
    }
  }

  public async extractProblemFromImages(imagePaths: string[]) {
    try {
      const imageParts = await Promise.all(imagePaths.map(path => this.fileToGenerativePart(path)))
      
      const prompt = `${this.systemPrompt}\n\nYou are a wingman. Please analyze these images and extract the following information in JSON format:\n{
  "problem_statement": "A clear statement of the problem or situation depicted in the images.",
  "context": "Relevant background or context from the images.",
  "suggested_responses": ["First possible answer or action", "Second possible answer or action", "..."],
  "reasoning": "Explanation of why these suggestions are appropriate."
}\nImportant: Return ONLY the JSON object, without any markdown formatting or code blocks.`

      const result = await this.requireModel().generateContent([prompt, ...imageParts])
      const response = await result.response
      const text = this.cleanJsonResponse(response.text())
      return JSON.parse(text)
    } catch (error) {
      console.error("Error extracting problem from images:", error)
      throw error
    }
  }

  public async generateSolution(problemInfo: any) {
    const prompt = `${this.systemPrompt}\n\nGiven this problem or situation:\n${JSON.stringify(problemInfo, null, 2)}\n\nPlease provide your response in the following JSON format:\n{
  "solution": {
    "code": "The code or main answer here.",
    "problem_statement": "Restate the problem or situation.",
    "context": "Relevant background/context.",
    "suggested_responses": ["First possible answer or action", "Second possible answer or action", "..."],
    "reasoning": "Explanation of why these suggestions are appropriate."
  }
}\nImportant: Return ONLY the JSON object, without any markdown formatting or code blocks.`

    console.log("[LLMHelper] Calling Gemini LLM for solution...");
    try {
      const result = await this.requireModel().generateContent(prompt)
      console.log("[LLMHelper] Gemini LLM returned result.");
      const response = await result.response
      const text = this.cleanJsonResponse(response.text())
      const parsed = JSON.parse(text)
      console.log("[LLMHelper] Parsed LLM response:", parsed)
      return parsed
    } catch (error) {
      console.error("[LLMHelper] Error in generateSolution:", error);
      throw error;
    }
  }

  public async debugSolutionWithImages(problemInfo: any, currentCode: string, debugImagePaths: string[]) {
    try {
      const imageParts = await Promise.all(debugImagePaths.map(path => this.fileToGenerativePart(path)))
      
      const prompt = `${this.systemPrompt}\n\nYou are a wingman. Given:\n1. The original problem or situation: ${JSON.stringify(problemInfo, null, 2)}\n2. The current response or approach: ${currentCode}\n3. The debug information in the provided images\n\nPlease analyze the debug information and provide feedback in this JSON format:\n{
  "solution": {
    "code": "The code or main answer here.",
    "problem_statement": "Restate the problem or situation.",
    "context": "Relevant background/context.",
    "suggested_responses": ["First possible answer or action", "Second possible answer or action", "..."],
    "reasoning": "Explanation of why these suggestions are appropriate."
  }
}\nImportant: Return ONLY the JSON object, without any markdown formatting or code blocks.`

      const result = await this.requireModel().generateContent([prompt, ...imageParts])
      const response = await result.response
      const text = this.cleanJsonResponse(response.text())
      const parsed = JSON.parse(text)
      console.log("[LLMHelper] Parsed debug LLM response:", parsed)
      return parsed
    } catch (error) {
      console.error("Error debugging solution with images:", error)
      throw error
    }
  }

  public async analyzeAudioFile(audioPath: string) {
    try {
      const audioData = await fs.promises.readFile(audioPath);
      const audioPart = {
        inlineData: {
          data: audioData.toString("base64"),
          mimeType: "audio/mp3"
        }
      };
      const prompt = `${this.systemPrompt}\n\nDescribe this audio clip in a short, concise answer. In addition to your main answer, suggest several possible actions or responses the user could take next based on the audio. Do not return a structured JSON object, just answer naturally as you would to a user.`;
      const result = await this.requireModel().generateContent([prompt, audioPart]);
      const response = await result.response;
      const text = response.text();
      return { text, timestamp: Date.now() };
    } catch (error) {
      console.error("Error analyzing audio file:", error);
      throw error;
    }
  }

  public async analyzeAudioFromBase64(data: string, mimeType: string) {
    try {
      const audioPart = {
        inlineData: {
          data,
          mimeType
        }
      };
      const prompt = `${this.systemPrompt}\n\nDescribe this audio clip in a short, concise answer. In addition to your main answer, suggest several possible actions or responses the user could take next based on the audio. Do not return a structured JSON object, just answer naturally as you would to a user and be concise.`;
      const result = await this.requireModel().generateContent([prompt, audioPart]);
      const response = await result.response;
      const text = response.text();
      return { text, timestamp: Date.now() };
    } catch (error) {
      console.error("Error analyzing audio from base64:", error);
      throw error;
    }
  }

  public async analyzeImageFile(imagePath: string) {
    try {
      const imageData = await fs.promises.readFile(imagePath);
      const imagePart = {
        inlineData: {
          data: imageData.toString("base64"),
          mimeType: "image/png"
        }
      };
      const prompt = `${this.systemPrompt}\n\nDescribe the content of this image in a short, concise answer. In addition to your main answer, suggest several possible actions or responses the user could take next based on the image. Do not return a structured JSON object, just answer naturally as you would to a user. Be concise and brief.`;
      const result = await this.requireModel().generateContent([prompt, imagePart]);
      const response = await result.response;
      const text = response.text();
      return { text, timestamp: Date.now() };
    } catch (error) {
      console.error("Error analyzing image file:", error);
      throw error;
    }
  }

  private async openAiContent(message: string, imagePath?: string) {
    if (!imagePath) return message
    return [
      { type: "text", text: message },
      {
        type: "image_url",
        image_url: { url: `data:image/png;base64,${(await fs.promises.readFile(imagePath)).toString("base64")}` }
      }
    ]
  }

  private async streamOpenAI(message: string, onDelta: (delta: string) => void, imagePath?: string): Promise<string> {
    if (!this.apiKey) throw new Error("Choose an OpenAI API key in Settings.")
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: this.modelName,
        stream: true,
        messages: [{ role: "user", content: await this.openAiContent(message, imagePath) }]
      })
    })
    if (!response.ok) {
      let detail = ""
      try {
        const data = (await response.json()) as { error?: { message?: string } }
        detail = data?.error?.message || ""
      } catch {
        detail = ""
      }
      throw new Error(detail || `OpenAI request failed (${response.status})`)
    }
    if (!response.body) throw new Error("OpenAI returned an empty answer.")
    let text = ""
    await readResponseLines(response.body, (line) => {
      const trimmed = line.trim()
      if (!trimmed.startsWith("data:")) return
      const payload = trimmed.slice(5).trim()
      if (!payload || payload === "[DONE]") return
      let delta = ""
      try {
        delta = openAiDelta(JSON.parse(payload))
      } catch {
        return
      }
      if (!delta) return
      text += delta
      onDelta(delta)
    })
    if (!text) throw new Error("OpenAI returned an empty answer.")
    return text
  }

  private async streamOllama(prompt: string, onDelta: (delta: string) => void, imageBase64?: string): Promise<string> {
    const response = await fetch(`${this.ollamaUrl}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.ollamaModel,
        prompt,
        stream: true,
        images: imageBase64 ? [imageBase64] : undefined,
        options: { temperature: 0.7, top_p: 0.9 }
      })
    })
    if (!response.ok) {
      throw new Error(`Ollama API error: ${response.status} ${response.statusText}`)
    }
    if (!response.body) {
      const data: OllamaResponse = await response.json()
      if (data.response) onDelta(data.response)
      return data.response
    }
    let text = ""
    await readResponseLines(response.body, (line) => {
      const trimmed = line.trim()
      if (!trimmed) return
      let data: OllamaResponse
      try {
        data = JSON.parse(trimmed) as OllamaResponse
      } catch {
        return
      }
      if (!data.response) return
      text += data.response
      onDelta(data.response)
    })
    return text
  }

  public async streamChat(message: string, imagePath: string | undefined, onDelta: (delta: string) => void): Promise<string> {
    const prompt = this.compose(message)
    try {
      if (this.useOllama) {
        const image = imagePath ? (await fs.promises.readFile(imagePath)).toString("base64") : undefined
        return await this.streamOllama(prompt, onDelta, image)
      }
      if (this.provider === "openai") return await this.streamOpenAI(prompt, onDelta, imagePath)
      if (!this.model) throw new Error("Choose a model and API key in Settings.")
      const parts = imagePath ? [prompt, await this.fileToGenerativePart(imagePath)] : [prompt]
      const result = await this.requireModel().generateContentStream(parts)
      let text = ""
      for await (const chunk of result.stream) {
        let delta = ""
        try {
          delta = chunk.text()
        } catch (error) {
          if (!text) throw error
          break
        }
        if (!delta) continue
        text += delta
        onDelta(delta)
      }
      if (!text) {
        try {
          text = (await result.response).text()
        } catch {
          text = ""
        }
        if (text) onDelta(text)
      }
      return text
    } catch (error) {
      console.error("[LLMHelper] Error in streamChat:", error)
      throw error
    }
  }

  public async chatWithGemini(message: string, imagePath?: string): Promise<string> {
    return this.streamChat(message, imagePath, () => {})
  }

  public async chat(message: string): Promise<string> {
    return this.chatWithGemini(message);
  }

  public isUsingOllama(): boolean {
    return this.useOllama;
  }

  public async getOllamaModels(): Promise<string[]> {
    if (!this.useOllama) return [];
    
    try {
      const response = await fetch(`${this.ollamaUrl}/api/tags`);
      if (!response.ok) throw new Error('Failed to fetch models');
      
      const data = await response.json();
      return data.models?.map((model: any) => model.name) || [];
    } catch (error) {
      console.error("[LLMHelper] Error fetching Ollama models:", error);
      return [];
    }
  }

  public getCurrentProvider(): "ollama" | "gemini" | "openai" {
    return this.useOllama ? "ollama" : this.provider;
  }

  public getCurrentModel(): string {
    return this.useOllama ? this.ollamaModel : this.modelName;
  }

  public async switchToOllama(model?: string, url?: string): Promise<void> {
    this.useOllama = true;
    if (url) this.ollamaUrl = url;
    
    if (model) {
      this.ollamaModel = model;
    } else {
      // Auto-detect first available model
      await this.initializeOllamaModel();
    }
    
    console.log(`[LLMHelper] Switched to Ollama: ${this.ollamaModel} at ${this.ollamaUrl}`);
  }

  public async switchToGemini(apiKey?: string): Promise<void> {
    if (apiKey) {
      const genAI = new GoogleGenerativeAI(apiKey);
      this.model = genAI.getGenerativeModel({ model: GEMINI_MODEL });
    }
    
    if (!this.model && !apiKey) {
      throw new Error("No Gemini API key provided and no existing model instance");
    }
    
    this.useOllama = false;
    console.log("[LLMHelper] Switched to Gemini");
  }

  public async testConnection(): Promise<{ success: boolean; error?: string }> {
    try {
      if (this.useOllama) {
        const available = await this.checkOllamaAvailable();
        if (!available) {
          return { success: false, error: `Ollama not available at ${this.ollamaUrl}` };
        }
        // Test with a simple prompt
        await this.callOllama("Hello");
        return { success: true };
      } else {
        if (!this.model) {
          return { success: false, error: "No Gemini model configured" };
        }
        // Test with a simple prompt
        const result = await this.requireModel().generateContent("Hello");
        const response = await result.response;
        const text = response.text(); // Ensure the response is valid
        if (text) {
          return { success: true };
        } else {
          return { success: false, error: "Empty response from Gemini" };
        }
      }
    } catch (error) {
      return { success: false, error: errorText(error) };
    }
  }
} 