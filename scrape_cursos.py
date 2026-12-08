import os
import requests
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

# 1. Configurar o cliente da Gemini API
# Certifique-se de definir a variável de ambiente: export GEMINI_API_KEY="sua_chave_aqui"
client = genai.Client()

def monitorar_cursos():
    url = "https://www.anhanguera.com/cursos/pos-graduacao/"
    
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
        "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.8,en;q=0.7",
    }

    print("1. Baixando a página...")
    response = requests.get(url, headers=headers)

    if response.status_code != 200:
        print(f"Erro ao acessar o site: status {response.status_code}")
        return

    html_bruto = response.text
    print("Página baixada com sucesso! Enviando para o Gemini...")

    # 2. Definir o esquema do JSON esperado (Usando Pydantic)
    class Curso(BaseModel):
        nome: str = Field(description="Nome do curso de pós-graduação")
        modalidade: str = Field(description="Ex: EAD, Presencial, Semipresencial")
        duracao: str = Field(description="Duração do curso se disponível, senão N/A")
        preco: str = Field(description="Valor do curso ou mensalidade se disponível, senão N/A")

    class ListaCursos(BaseModel):
        cursos: list[Curso]

    # 3. Prompt para o AI Studio / Gemini
    prompt = f"""
    Analise o documento HTML fornecido abaixo e extraia TODOS os cursos de pós-graduação listados.
    Ignore menus, links de rodapé ou ofertas genéricas. Foque apenas na lista de cursos oferecidos.

    Conteúdo HTML:
    {html_bruto}
    """

    # 4. Chamada da API usando o modelo Gemini 2.5 Flash
    response_ai = client.models.generate_content(
        model='gemini-2.5-flash',
        contents=prompt,
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=ListaCursos,
            temperature=0.1 # Temperatura baixa para ser estrito e preciso
        ),
    )

    print("\n--- Resultado Extraído em JSON ---")
    print(response_ai.text)

if __name__ == "__main__":
    monitorar_cursos()
