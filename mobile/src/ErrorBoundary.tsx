import { Component, type ErrorInfo, type ReactNode } from "react";
import { SafeAreaView, View } from "react-native";
import { Button, C, Card, T } from "./ui";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("[DEPIORO Mobile ErrorBoundary]", error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: C.bg, justifyContent: "center", padding: 20 }}>
        <Card style={{ alignItems: "center", gap: 10, paddingVertical: 24 }}>
          <T bold size={18} style={{ textAlign: "center" }}>
            Something went wrong
          </T>
          <T muted size={13} style={{ textAlign: "center", lineHeight: 19 }}>
            This screen ran into an unexpected error. Your data is safe—tap below to recover.
          </T>
          {!!this.state.error.message && (
            <View
              style={{
                backgroundColor: "#f8fafc",
                borderWidth: 1,
                borderColor: C.border,
                borderRadius: 10,
                paddingHorizontal: 12,
                paddingVertical: 8,
                width: "100%",
              }}
            >
              <T size={12} muted style={{ textAlign: "center" }}>
                {this.state.error.message}
              </T>
            </View>
          )}
          <Button
            title="Try again"
            onPress={() => this.setState({ error: null })}
            style={{ marginTop: 6, minWidth: 160 }}
          />
        </Card>
      </SafeAreaView>
    );
  }
}
