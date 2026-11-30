import styled, { keyframes } from 'styled-components';

const spin = keyframes`
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
`;

const Container = styled.div`
  display: inline-flex;
  align-items: center;
  justify-content: center;
`;

const Spinner = styled.div`
  width: ${props => props.size}px;
  height: ${props => props.size}px;
  border: 3px solid rgba(0, 217, 255, 0.2);
  border-top: 3px solid #00d9ff;
  border-right: 3px solid #06b6d4;
  border-radius: 50%;
  animation: ${spin} 1s linear infinite;
`;

const Loader = ({ size = 64 }) => {
  return (
    <Container>
      <Spinner size={size} />
    </Container>
  );
};

export default Loader;
