import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;

/** Batch input: each line holds total units and the desired minimum for a SKU. */
public final class Reorder {
    static long suggested(long units, long minimum) {
        if (units < 0 || minimum < 0) throw new IllegalArgumentException("Negative stock");
        return Math.max(0L, minimum - units);
    }

    public static void main(String[] args) throws Exception {
        try (var reader = new BufferedReader(
                new InputStreamReader(System.in, StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                var fields = line.split(" ");
                System.out.println(suggested(Long.parseLong(fields[0]), Long.parseLong(fields[1])));
            }
        }
    }
}
