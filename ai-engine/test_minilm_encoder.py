from sentence_transformers import SentenceTransformer


MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"


def main():
    print("=" * 70)
    print("Fraud.ai — MiniLM Encoder Test")
    print("=" * 70)

    print("\nLoading pretrained encoder:")
    print(MODEL_NAME)

    model = SentenceTransformer(MODEL_NAME)

    print("\nModel loaded successfully.")

    transactions = [
        (
            "Transaction amount 245.50. "
            "Product category W. Visa card. "
            "Purchase made at 02:00. "
            "Email domain unknown."
        ),
        (
            "Transaction amount 12.99. "
            "Product category C. Mastercard card. "
            "Purchase made at 14:30. "
            "Known email domain."
        ),
        (
            "Transaction amount 950.00. "
            "Product category W. Visa card. "
            "Purchase made at 03:15. "
            "Unusual transaction context."
        ),
    ]

    print("\nEncoding transaction contexts...")

    embeddings = model.encode(
        transactions,
        batch_size=3,
        show_progress_bar=False,
        normalize_embeddings=True,
        convert_to_numpy=True,
    )

    print("\nEmbedding shape:")
    print(embeddings.shape)

    print("\nExpected:")
    print("(3, 384)")

    print("\nFirst embedding:")
    print(embeddings[0])

    print("\nChecking values...")

    print(
        "Minimum:",
        float(embeddings.min())
    )

    print(
        "Maximum:",
        float(embeddings.max())
    )

    print(
        "Embedding dimension:",
        embeddings.shape[1]
    )

    print("\n" + "=" * 70)
    print("MiniLM encoder test complete")
    print("=" * 70)


if __name__ == "__main__":
    main()